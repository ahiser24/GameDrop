use std::path::PathBuf;
use std::sync::atomic::{AtomicU16, Ordering};
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;

static SERVER_PORT: AtomicU16 = AtomicU16::new(0);

pub fn get_server_port() -> u16 {
    SERVER_PORT.load(Ordering::SeqCst)
}

pub async fn start_stream_server() -> Result<u16, Box<dyn std::error::Error + Send + Sync>> {
    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let port = listener.local_addr()?.port();
    SERVER_PORT.store(port, Ordering::SeqCst);
    println!("[StreamServer] Local video streaming server listening on http://127.0.0.1:{}", port);

    tokio::spawn(async move {
        loop {
            let (mut socket, _) = match listener.accept().await {
                Ok(conn) => conn,
                Err(_) => break,
            };

            let _ = socket.set_nodelay(true);

            tokio::spawn(async move {
                let mut buf = [0u8; 4096];
                loop {
                    let n = match socket.read(&mut buf).await {
                        Ok(n) if n > 0 => n,
                        _ => return,
                    };
                    let req_str = String::from_utf8_lossy(&buf[..n]);

                    let first_line = req_str.lines().next().unwrap_or("");
                    let mut parts = first_line.split_whitespace();
                    let method = parts.next().unwrap_or("");
                    let uri = parts.next().unwrap_or("");

                    if method == "OPTIONS" {
                        let resp = "HTTP/1.1 204 No Content\r\n\
Access-Control-Allow-Origin: *\r\n\
Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n\
Access-Control-Allow-Headers: Range, Content-Type\r\n\
Access-Control-Max-Age: 86400\r\n\
Content-Length: 0\r\n\
Connection: keep-alive\r\n\
\r\n";
                        let _ = socket.write_all(resp.as_bytes()).await;
                        continue;
                    }

                    if method != "GET" && method != "HEAD" {
                        let _ = socket.write_all(b"HTTP/1.1 405 Method Not Allowed\r\nConnection: close\r\n\r\n").await;
                        return;
                    }

                    // Extract path query param: /video?path=...
                    let file_path = if let Some(idx) = uri.find("path=") {
                        let query = &uri[idx + 5..];
                        let end = query.find('&').unwrap_or(query.len());
                        percent_encoding::percent_decode_str(&query[..end])
                            .decode_utf8_lossy()
                            .to_string()
                    } else {
                        let _ = socket.write_all(b"HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n").await;
                        return;
                    };

                    let path = PathBuf::from(&file_path);
                    if !path.exists() {
                        eprintln!("[StreamServer] 404 Not Found: {}", file_path);
                        let _ = socket.write_all(b"HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n").await;
                        return;
                    }

                    let file_len = match tokio::fs::metadata(&path).await {
                        Ok(m) => m.len(),
                        Err(_) => {
                            let _ = socket.write_all(b"HTTP/1.1 500 Internal Server Error\r\nConnection: close\r\n\r\n").await;
                            return;
                        }
                    };

                    if file_len == 0 {
                        let resp = "HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                        let _ = socket.write_all(resp.as_bytes()).await;
                        return;
                    }

                    // Parse Range header if present: Range: bytes=start-end
                    let mut range_start = 0u64;
                    let mut range_end = file_len - 1;
                    let mut is_partial = false;

                    for line in req_str.lines() {
                        let lower = line.to_lowercase();
                        if lower.starts_with("range:") {
                            if let Some(eq_idx) = line.find('=') {
                                let spec = line[eq_idx + 1..].trim();
                                if let Some((start_s, end_s)) = spec.split_once('-') {
                                    if let Ok(s) = start_s.trim().parse::<u64>() {
                                        range_start = s;
                                        is_partial = true;
                                    }
                                    let end_trimmed = end_s.trim();
                                    if !end_trimmed.is_empty() {
                                        if let Ok(e) = end_trimmed.parse::<u64>() {
                                            if e >= range_start && e < file_len {
                                                range_end = e;
                                                is_partial = true;
                                            }
                                        }
                                    }
                                }
                            }
                            break;
                        }
                    }

                    if range_start >= file_len {
                        let resp = format!(
                            "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{}\r\nConnection: close\r\n\r\n",
                            file_len
                        );
                        let _ = socket.write_all(resp.as_bytes()).await;
                        return;
                    }

                    let content_length = (range_end - range_start) + 1;
                    let (status_line, content_range_hdr) = if is_partial {
                        (
                            "HTTP/1.1 206 Partial Content",
                            format!("Content-Range: bytes {}-{}/{}\r\n", range_start, range_end, file_len),
                        )
                    } else {
                        ("HTTP/1.1 200 OK", String::new())
                    };

                    let mime = match path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase().as_str() {
                        "webm" => "video/webm",
                        "mkv" => "video/x-matroska",
                        "mov" => "video/quicktime",
                        "avi" => "video/x-msvideo",
                        _ => "video/mp4",
                    };

                    let headers = format!(
                        "{status_line}\r\n\
Content-Type: {mime}\r\n\
Accept-Ranges: bytes\r\n\
Content-Length: {content_length}\r\n\
{content_range_hdr}\
Cache-Control: no-store\r\n\
Access-Control-Allow-Origin: *\r\n\
Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n\
Access-Control-Allow-Headers: Range, Content-Type\r\n\
Connection: keep-alive\r\n\
\r\n"
                    );

                    if socket.write_all(headers.as_bytes()).await.is_err() {
                        return;
                    }

                    if method == "HEAD" {
                        continue;
                    }

                    // Stream requested byte range using a 256KB buffer to minimize syscall overhead during high-bitrate playback
                    if let Ok(mut file) = tokio::fs::File::open(&path).await {
                        if file.seek(std::io::SeekFrom::Start(range_start)).await.is_ok() {
                            let mut reader = BufReader::with_capacity(256 * 1024, file.take(content_length));
                            if tokio::io::copy_buf(&mut reader, &mut socket).await.is_err() {
                                return;
                            }
                            if socket.flush().await.is_err() {
                                return;
                            }
                        } else {
                            return;
                        }
                    } else {
                        return;
                    }
                }
            });
        }
    });

    Ok(port)
}
