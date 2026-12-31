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
    pub fn input(&self) -> crate::program::Input<'static> {
        let lang = crate::language("en").unwrap();
        crate::program::Input { name: self.name.into(), text: self.text.into(), lang, wording: Some(self.wording) }
    }
    /// Language codes and the library's name in each.
    fn titles(&self) -> impl Iterator<Item = (&'static str, &'static str)> {
        self.wording.lines().skip(1).map_while(|t| t.strip_prefix("  ")?.split_once(' '))
    }
    pub fn title(&self, code: &str) -> &'static str {
        self.titles().find(|t| t.0 == code).map_or(self.name, |t| t.1)
    }
}
/// Every library with its name in a language and what it is for.
pub fn overview(l: &crate::syntax::Lang) -> String {
    let about = |t: &'static str| t.split(['[', ']']).nth(1).unwrap_or("").trim();
    ALL.iter().map(|x| format!("{:<14} {}\n", x.title(&l.code), about(x.text))).collect()
}
/// The phrases of a library.
pub fn describe(name: &str, l: &crate::syntax::Lang) -> Result<String, String> {
    use crate::{ops::*, program::*, syntax::*};
    let Some(lib) = find(name) else { return Err(format!("there is no library \"{name}\"; there are: {}", names().join(", "))) };
    let en = crate::language("en").unwrap();
    let ask = format!("This program uses the library \"{}\".", lib.name);
    let p = crate::files::load(&["ask".into()], Some(en), &|_| Ok(ask.clone())).map_err(|e| listed(&e))?;
    let file = p.files.iter().position(|f| f == lib.name).unwrap();
    let p = p.program;
    let w = Writer { l, names: &p.names, parens: false, quoted: false, blocks: false };
    let mut s = w.sentence(&Node::new("use", vec![Node::text("text", lib.name)])) + "\n";
    // Its own phrases, not those of libraries that it uses.
    let mine = p.sents.iter().filter(|s| s.file == file && is_unit(s.n.op)).map(|s| s.n.kids[introduced(s.n.op).unwrap()].id());
    let mine: Vec<&Func> = mine.map(|i| &p.names.funcs[i]).collect();
    for role in [Role::Value, Role::Test, Role::Action] {
        let texts = mine.iter().filter_map(|f| match f {
            Func::Phrase(r, v) if *r == role => Some(&v.iter().find(|x| x.lang == l.code).unwrap_or(&v[0]).text),
            _ => None,
        });
        let texts: String = texts.map(|t| format!("  {t}\n")).collect();
        if !texts.is_empty() {
            s += &format!("\n{texts}");
        }
    }
    Ok(s)
}
