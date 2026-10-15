//! Tokens are byte pieces, and one character can span several of them (emoji,
//! CJK, accented letters). This is the engine's equivalent of
//! `TextDecoder.decode(chunk, { stream: true })` on the HTTP path.

#[derive(Default)]
pub struct Utf8Stream {
    buf: Vec<u8>,
}

impl Utf8Stream {
    /// Append bytes and return every complete character so far. An incomplete
    /// trailing sequence is held for the next call; invalid bytes become U+FFFD.
    pub fn push(&mut self, bytes: &[u8]) -> String {
        self.buf.extend_from_slice(bytes);
        let mut out = String::new();
        loop {
            match std::str::from_utf8(&self.buf) {
                Ok(s) => {
                    out.push_str(s);
                    self.buf.clear();
                    return out;
                }
                Err(e) => {
                    let valid = e.valid_up_to();
                    // The prefix was just validated, so this cannot fail.
                    out.push_str(std::str::from_utf8(&self.buf[..valid]).unwrap());
                    match e.error_len() {
                        // Incomplete sequence at the end: wait for more bytes.
                        None => {
                            self.buf.drain(..valid);
                            return out;
                        }
                        Some(bad) => {
                            out.push('\u{FFFD}');
                            self.buf.drain(..valid + bad);
                        }
                    }
                }
            }
        }
    }

    /// End of stream: whatever is left can never complete.
    pub fn flush(&mut self) -> String {
        let out = String::from_utf8_lossy(&self.buf).into_owned();
        self.buf.clear();
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn multibyte_split_one_byte_at_a_time() {
        let text = "héllo 🐦 世界";
        let mut s = Utf8Stream::default();
        let mut out = String::new();
        for b in text.as_bytes() {
            out += &s.push(&[*b]);
        }
        out += &s.flush();
        assert_eq!(out, text);
    }

    #[test]
    fn holds_incomplete_tail() {
        let mut s = Utf8Stream::default();
        let bird = "🐦".as_bytes();
        assert_eq!(s.push(&bird[..2]), "");
        assert_eq!(s.push(&bird[2..]), "🐦");
    }

    #[test]
    fn invalid_bytes_become_replacement() {
        let mut s = Utf8Stream::default();
        assert_eq!(s.push(&[b'a', 0xFF, b'b']), "a\u{FFFD}b");
    }
}
