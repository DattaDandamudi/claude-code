//! Languages, sentences and trees. The reader turns sentences of any language into one tree; the writer turns
//! the tree into sentences of any language.
mod lang;
mod names;
mod parse;
mod sense;
mod source;
mod tree;
mod write;
pub use lang::*;
pub use names::*;
pub use parse::*;
pub use source::*;
pub use tree::*;
pub use write::*;
