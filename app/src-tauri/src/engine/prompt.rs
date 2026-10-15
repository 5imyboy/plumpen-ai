//! Qwen3.5 chat formatting, done by hand.
//!
//! llama-server renders the model's embedded Jinja template; llama.cpp's C API
//! only has a heuristic template matcher that ignores `enable_thinking`. This
//! reproduces the parts of the template Plumpen uses (user/assistant turns, no
//! tools, no images), checked against the template in Qwen3.5-2B-Q4_K_M.gguf.

use serde::Deserialize;

#[derive(Deserialize)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

pub fn chatml(messages: &[ChatMessage], thinking: bool) -> String {
    let mut out = String::new();
    for m in messages {
        // Earlier assistant turns go back without their reasoning, as the
        // template does; Plumpen keeps reasoning out of `content` already.
        out.push_str("<|im_start|>");
        out.push_str(&m.role);
        out.push('\n');
        out.push_str(m.content.trim());
        out.push_str("<|im_end|>\n");
    }
    out.push_str("<|im_start|>assistant\n");
    // The template's own on/off switch: an open think block lets the model
    // reason, an empty closed one makes it answer directly.
    out.push_str(if thinking { "<think>\n" } else { "<think>\n\n</think>\n\n" });
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn msg(role: &str, content: &str) -> ChatMessage {
        ChatMessage { role: role.into(), content: content.into() }
    }

    #[test]
    fn matches_template_output() {
        let history = [msg("user", " hi "), msg("assistant", "Hello!"), msg("user", "again")];
        assert_eq!(
            chatml(&history, false),
            "<|im_start|>user\nhi<|im_end|>\n\
             <|im_start|>assistant\nHello!<|im_end|>\n\
             <|im_start|>user\nagain<|im_end|>\n\
             <|im_start|>assistant\n<think>\n\n</think>\n\n"
        );
        assert!(chatml(&history, true).ends_with("<|im_start|>assistant\n<think>\n"));
    }
}
