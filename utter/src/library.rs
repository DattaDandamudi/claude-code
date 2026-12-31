//! The libraries that come with the compiler. They are written in Utter.

pub struct Library {
    pub name: &'static str,
    pub text: &'static str,
    /// its name and its phrases in other languages: the English wording, then one indented line for each language
    pub wording: &'static str,
}
macro_rules! libraries { ($($n:literal)*) => { &[$(Library {
    name: $n,
    text: include_str!(concat!("../lib/", $n, ".utter")),
    wording: include_str!(concat!("../lib/", $n, ".words")),
}),*] } }
const ALL: &[Library] = libraries!("mathematics" "statistics" "lists" "texts" "chance" "easing" "geometry" "shapes" "colors" "patterns"
    "motion" "music" "grids" "data" "dates" "codes" "matrices");

/// A library by its name in any language.
pub fn find(name: &str) -> Option<&'static Library> {
    let name = name.to_lowercase();
    ALL.iter().find(|l| l.name == name || l.titles().any(|t| t.1.to_lowercase() == name))
}
pub fn names() -> Vec<&'static str> {
    ALL.iter().map(|l| l.name).collect()
}
impl Library {
    /// Language codes and the library's name in each.
    fn titles(&self) -> impl Iterator<Item = (&'static str, &'static str)> {
        self.wording.lines().skip(1).map_while(|t| t.strip_prefix("  ")?.split_once(' '))
    }
    pub fn title(&self, code: &str) -> &'static str {
        self.titles().find(|t| t.0 == code).map_or(self.name, |t| t.1)
    }
}
