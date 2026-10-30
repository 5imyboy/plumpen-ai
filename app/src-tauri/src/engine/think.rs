//! Splits raw model output into reasoning and visible reply.
//!
//! llama-server does this for us on the HTTP path (`delta.reasoning_content` vs
//! `delta.content`). In-process we see one text stream with `<think>…</think>`
//! inline, and a tag can arrive split across tokens ("</th" + "ink>"), so a
//! partial tag at the end of a chunk is held back until it resolves. Same class
//! of bug that `SSEParser` guards against on the web side.

const OPEN: &str = "<think>";
const CLOSE: &str = "</think>";

#[derive(Debug, PartialEq)]
pub enum Piece {
    Reasoning(String),
    Content(String),
}

pub struct ThinkSplitter {
    in_think: bool,
    /// A possible partial tag held over from the previous chunk.
    pending: String,
    /// Strip leading whitespace from the next text emitted, like llama-server
    /// does at the start of each channel.
    trim_next: bool,
}

impl ThinkSplitter {
    /// `in_think` is true when the prompt itself ended in `<think>\n`, which is
    /// how Qwen3.5's template turns thinking on.
    pub fn new(in_think: bool) -> Self {
        Self { in_think, pending: String::new(), trim_next: true }
    }

    pub fn push(&mut self, text: &str) -> Vec<Piece> {
        let mut buf = std::mem::take(&mut self.pending);
        buf.push_str(text);
        let mut out = Vec::new();

        loop {
            let tag = if self.in_think { CLOSE } else { OPEN };
            if let Some(i) = buf.find(tag) {
                self.emit(&buf[..i], &mut out);
                self.in_think = !self.in_think;
                self.trim_next = true;
                buf.drain(..i + tag.len());
                continue;
            }
            // Hold back the longest tail that could still grow into the tag.
            let keep = (1..tag.len())
                .rev()
                .find(|&k| buf.ends_with(&tag[..k]))
                .unwrap_or(0);
            let split = buf.len() - keep;
            self.emit(&buf[..split], &mut out);
            self.pending = buf[split..].to_string();
            return out;
        }
    }

    /// End of stream: a held-back partial tag was just text after all.
    pub fn flush(&mut self) -> Vec<Piece> {
        let rest = std::mem::take(&mut self.pending);
        let mut out = Vec::new();
        self.emit(&rest, &mut out);
        out
    }

    fn emit(&mut self, text: &str, out: &mut Vec<Piece>) {
        let text = if self.trim_next { text.trim_start() } else { text };
        if text.is_empty() {
            return;
        }
        self.trim_next = false;
        out.push(if self.in_think {
            Piece::Reasoning(text.to_string())
        } else {
            Piece::Content(text.to_string())
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Feed `text` in fixed-size slices and join each channel back together.
    fn run(in_think: bool, text: &str, size: usize) -> (String, String) {
        let mut s = ThinkSplitter::new(in_think);
        let chars: Vec<char> = text.chars().collect();
        let mut pieces = Vec::new();
        for chunk in chars.chunks(size) {
            pieces.extend(s.push(&chunk.iter().collect::<String>()));
        }
        pieces.extend(s.flush());
        let (mut r, mut c) = (String::new(), String::new());
        for p in pieces {
            match p {
                Piece::Reasoning(t) => r += &t,
                Piece::Content(t) => c += &t,
            }
        }
        (r, c)
    }

    #[test]
    fn thinking_prefilled_then_answer() {
        let out = "Let me count.\n</think>\n\nHello there friend, hi!";
        for size in 1..=out.len() {
            assert_eq!(
                run(true, out, size),
                ("Let me count.\n".into(), "Hello there friend, hi!".into()),
                "slice size {size}"
            );
        }
    }

    #[test]
    fn thinking_off_is_all_content() {
        assert_eq!(run(false, "\n\nJust an answer.", 1), ("".into(), "Just an answer.".into()));
    }

    #[test]
    fn model_opens_its_own_think_block() {
        let out = "<think>hmm</think>answer";
        for size in 1..=out.len() {
            assert_eq!(run(false, out, size), ("hmm".into(), "answer".into()), "slice size {size}");
        }
    }

    #[test]
    fn partial_tag_that_never_completes_is_text() {
        assert_eq!(run(false, "a < b and </thin", 1), ("".into(), "a < b and </thin".into()));
        assert_eq!(run(true, "x </thi", 1), ("x </thi".into(), "".into()));
    }

    #[test]
    fn multibyte_text_around_tags() {
        let out = "考える🐦</think>答え🐦";
        for size in 1..=4 {
            assert_eq!(run(true, out, size), ("考える🐦".into(), "答え🐦".into()));
        }
    }

    #[test]
    fn stops_mid_reasoning() {
        // Stop pressed before the model ever closed its thought.
        assert_eq!(run(true, "still thinking", 3), ("still thinking".into(), "".into()));
    }
}
