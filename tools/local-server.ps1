param(
  [string]$Root = (Split-Path -Parent $PSScriptRoot),
  [int]$Port = 4444
)

$ErrorActionPreference = 'Stop'
$rootFull = [System.IO.Path]::GetFullPath($Root).TrimEnd('\', '/')

$csharp = @"
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

public sealed class GothamLocalServer {
    private readonly string _root;
    private readonly string _rootPrefix;
    private readonly int _port;
    private const long MAX_OPEN_RANGE_BYTES = 2 * 1024 * 1024; // 2 MB cap for open-ended Range: bytes=N-

    private static readonly Dictionary<string, string> MimeTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) {
        { ".html", "text/html; charset=utf-8" },
        { ".htm", "text/html; charset=utf-8" },
        { ".js", "application/javascript; charset=utf-8" },
        { ".css", "text/css; charset=utf-8" },
        { ".json", "application/json; charset=utf-8" },
        { ".png", "image/png" },
        { ".jpg", "image/jpeg" },
        { ".jpeg", "image/jpeg" },
        { ".webp", "image/webp" },
        { ".svg", "image/svg+xml" },
        { ".otf", "font/otf" },
        { ".ttf", "font/ttf" },
        { ".woff2", "font/woff2" },
        { ".mp4", "video/mp4" },
        { ".webm", "video/webm" },
        { ".mp3", "audio/mpeg" },
        { ".wav", "audio/wav" },
        { ".ico", "image/x-icon" }
    };

    private static readonly Regex RangeRegex = new Regex(@"bytes=(\d+)-(\d*)", RegexOptions.Compiled | RegexOptions.IgnoreCase);

    public GothamLocalServer(string root, int port) {
        _root = Path.GetFullPath(root).TrimEnd('\\', '/');
        _rootPrefix = _root + Path.DirectorySeparatorChar;
        _port = port;
    }

    private string ResolveSafeFile(string urlPath) {
        if (string.IsNullOrEmpty(urlPath)) urlPath = "/";
        int q = urlPath.IndexOf('?');
        string clean = q >= 0 ? urlPath.Substring(0, q) : urlPath;
        string rel = Uri.UnescapeDataString(clean.TrimStart('/'));
        if (string.IsNullOrWhiteSpace(rel)) rel = "index.html";
        rel = rel.Replace('/', Path.DirectorySeparatorChar);
        string full = Path.GetFullPath(Path.Combine(_root, rel));
        if (!full.Equals(_root, StringComparison.OrdinalIgnoreCase) &&
            !full.StartsWith(_rootPrefix, StringComparison.OrdinalIgnoreCase)) {
            return null;
        }
        return File.Exists(full) ? full : null;
    }

    private static string GetMimeType(string fullPath) {
        string ext = Path.GetExtension(fullPath) ?? "";
        string mime;
        return MimeTypes.TryGetValue(ext, out mime) ? mime : "application/octet-stream";
    }

    private static bool TryParseRange(string rangeHeader, long totalLen, out long start, out long end) {
        start = 0;
        end = totalLen - 1;
        if (string.IsNullOrEmpty(rangeHeader)) return false;
        Match m = RangeRegex.Match(rangeHeader);
        if (!m.Success) return false;
        if (!long.TryParse(m.Groups[1].Value, out start)) return false;
        bool openEnded = string.IsNullOrEmpty(m.Groups[2].Value);
        if (openEnded) {
            long capped = start + MAX_OPEN_RANGE_BYTES - 1;
            end = capped < totalLen - 1 ? capped : totalLen - 1;
        } else {
            if (!long.TryParse(m.Groups[2].Value, out end)) return false;
            if (end >= totalLen) end = totalLen - 1;
        }
        return true;
    }

    private static void StreamBytes(FileStream fs, Stream output, long start, long count) {
        fs.Position = start;
        byte[] buf = new byte[65536];
        long rem = count;
        while (rem > 0) {
            int toRead = (int)(rem < buf.Length ? rem : buf.Length);
            int n = fs.Read(buf, 0, toRead);
            if (n <= 0) break;
            output.Write(buf, 0, n);
            rem -= n;
        }
    }

    public void RunHttpListener() {
        HttpListener listener = new HttpListener();
        listener.Prefixes.Add("http://localhost:" + _port + "/");
        listener.Start();
        Console.WriteLine("  READY ON http://localhost:" + _port + "/index.html");
        try {
            while (listener.IsListening) {
                HttpListenerContext ctx = listener.GetContext();
                ThreadPool.QueueUserWorkItem(_ => HandleHttpContext(ctx));
            }
        } finally {
            try { listener.Stop(); } catch {}
            try { listener.Close(); } catch {}
        }
    }

    private void HandleHttpContext(HttpListenerContext ctx) {
        HttpListenerRequest req = ctx.Request;
        HttpListenerResponse res = ctx.Response;
        try {
            string urlPath = req.Url != null ? req.Url.AbsolutePath : "/";
            string full = ResolveSafeFile(urlPath);
            if (full == null) {
                if (string.Equals(urlPath, "/favicon.ico", StringComparison.OrdinalIgnoreCase)) {
                    res.StatusCode = 204;
                    res.Close();
                    return;
                }
                res.StatusCode = 404;
                res.Close();
                return;
            }
            bool isHead = string.Equals(req.HttpMethod, "HEAD", StringComparison.OrdinalIgnoreCase);
            res.ContentType = GetMimeType(full);
            res.AddHeader("Cache-Control", "no-cache");
            res.AddHeader("Accept-Ranges", "bytes");

            using (FileStream fs = new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.ReadWrite)) {
                long len = fs.Length;
                string range = req.Headers["Range"];
                long start, end;
                if (TryParseRange(range, len, out start, out end)) {
                    if (start < 0 || start >= len || start > end) {
                        res.StatusCode = 416;
                        res.AddHeader("Content-Range", "bytes */" + len);
                        res.Close();
                        return;
                    }
                    long chunk = end - start + 1;
                    res.StatusCode = 206;
                    res.AddHeader("Content-Range", "bytes " + start + "-" + end + "/" + len);
                    res.ContentLength64 = chunk;
                    if (!isHead) {
                        StreamBytes(fs, res.OutputStream, start, chunk);
                    }
                } else {
                    res.StatusCode = 200;
                    res.ContentLength64 = len;
                    if (!isHead) {
                        StreamBytes(fs, res.OutputStream, 0, len);
                    }
                }
            }
        } catch {
            // Client disconnected or aborted mid-stream — safe to ignore
        } finally {
            try { res.Close(); } catch {}
        }
    }

    public void RunTcpFallback() {
        TcpListener tcp = new TcpListener(IPAddress.Loopback, _port);
        tcp.Start();
        Console.WriteLine("  READY ON http://localhost:" + _port + "/index.html (TCP)");
        try {
            while (true) {
                TcpClient client = tcp.AcceptTcpClient();
                ThreadPool.QueueUserWorkItem(_ => HandleTcpClient(client));
            }
        } finally {
            try { tcp.Stop(); } catch {}
        }
    }

    private void HandleTcpClient(TcpClient client) {
        try {
            using (client)
            using (NetworkStream stream = client.GetStream()) {
                stream.ReadTimeout = 5000;
                StreamReader reader = new StreamReader(stream, Encoding.ASCII, false, 4096, true);
                string reqLine = reader.ReadLine();
                if (string.IsNullOrWhiteSpace(reqLine)) return;
                string[] parts = reqLine.Split(' ');
                string method = parts.Length >= 1 ? parts[0] : "GET";
                string urlPath = parts.Length >= 2 ? parts[1] : "/";
                bool isHead = string.Equals(method, "HEAD", StringComparison.OrdinalIgnoreCase);

                string rangeHeader = null;
                while (true) {
                    string h = reader.ReadLine();
                    if (string.IsNullOrEmpty(h)) break;
                    if (h.StartsWith("Range:", StringComparison.OrdinalIgnoreCase)) {
                        rangeHeader = h.Substring(6).Trim();
                    }
                }

                string full = ResolveSafeFile(urlPath);
                if (full == null) {
                    if (string.Equals(urlPath, "/favicon.ico", StringComparison.OrdinalIgnoreCase)) {
                        byte[] nc = Encoding.ASCII.GetBytes("HTTP/1.1 204 No Content\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                        stream.Write(nc, 0, nc.Length);
                        return;
                    }
                    byte[] nf = Encoding.ASCII.GetBytes("HTTP/1.1 404 Not Found\r\nContent-Length: 9\r\nConnection: close\r\n\r\nNot Found");
                    stream.Write(nf, 0, nf.Length);
                    return;
                }

                string ctype = GetMimeType(full);
                using (FileStream fs = new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.ReadWrite)) {
                    long len = fs.Length;
                    long start, end;
                    if (TryParseRange(rangeHeader, len, out start, out end)) {
                        if (start < 0 || start >= len || start > end) {
                            byte[] r416 = Encoding.ASCII.GetBytes("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */" + len + "\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                            stream.Write(r416, 0, r416.Length);
                            return;
                        }
                        long chunk = end - start + 1;
                        string hdr = "HTTP/1.1 206 Partial Content\r\nContent-Type: " + ctype + "\r\nAccept-Ranges: bytes\r\nContent-Range: bytes " + start + "-" + end + "/" + len + "\r\nContent-Length: " + chunk + "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n";
                        byte[] hb = Encoding.ASCII.GetBytes(hdr);
                        stream.Write(hb, 0, hb.Length);
                        if (!isHead) {
                            StreamBytes(fs, stream, start, chunk);
                        }
                    } else {
                        string hdr = "HTTP/1.1 200 OK\r\nContent-Type: " + ctype + "\r\nAccept-Ranges: bytes\r\nContent-Length: " + len + "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n";
                        byte[] hb = Encoding.ASCII.GetBytes(hdr);
                        stream.Write(hb, 0, hb.Length);
                        if (!isHead) {
                            StreamBytes(fs, stream, 0, len);
                        }
                    }
                }
            }
        } catch {
            // Client disconnected
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -Language CSharp
$server = New-Object GothamLocalServer($rootFull, $Port)
try {
  $server.RunHttpListener()
} catch {
  $server.RunTcpFallback()
}
