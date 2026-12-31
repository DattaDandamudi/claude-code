//! The libraries that come with the compiler. They are written in Utter.

pub struct Library {
    pub name: &'static str,
    pub text: &'static str,
    /// its phrases in other languages
    pub wording: &'static str,
}
const ALL: &[Library] = &[];

pub fn find(name: &str) -> Option<&'static Library> {
    let same = |l: &&Library| l.name == name.to_lowercase();
    ALL.iter().find(same)
}
pub fn names() -> Vec<&'static str> {
    ALL.iter().map(|l| l.name).collect()
}
