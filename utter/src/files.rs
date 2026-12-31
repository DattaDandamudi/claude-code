//! The files of a program: reads them with everything they ask for, and turns them into meaning.
use crate::{library, lower, program::*, say, syntax::*};
use std::path::Path;

/// A program that was read, the language of its first file, and all files with their text; libraries come first.
pub struct Loaded {
    pub program: Program,
    pub lang: &'static Lang,
    pub files: Vec<String>,
}
pub type Open<'a> = &'a dyn Fn(&str) -> std::io::Result<String>;

pub fn from_disk(f: &str) -> std::io::Result<String> {
    std::fs::read_to_string(f)
}
/// The language that understands the most sentences wins.
pub fn detect(text: &str) -> &'static Lang {
    crate::all().iter().max_by_key(|l| (Program::understood(text, l), l.code == "en")).unwrap()
}
pub fn load(files: &[String], force: Option<&'static Lang>, open: Open) -> Result<Loaded, Vec<Fault>> {
    let get = |f: &str| {
        let text = open(f)?;
        let lang = force.unwrap_or_else(|| detect(&text));
        Ok(Input { name: f.to_string(), text, lang, wording: None })
    };
    let mut own: Vec<Input> = vec![];
    for f in files {
        own.push(get(f).map_err(|e: std::io::Error| vec![Fault::new(f, 1, e.to_string())])?);
    }
    let mut libs: Vec<Input> = vec![];
    let (mut i, mut j) = (0, 0);
    while i < own.len() || j < libs.len() {
        let f = if i < own.len() { &own[i] } else { &libs[j] };
        let (name, lang, asks) = (f.name.clone(), f.lang, Program::uses(&f.text, f.lang));
        if i < own.len() {
            i += 1
        } else {
            j += 1
        }
        for (is_file, what, line) in asks {
            if is_file {
                let path = Path::new(&name).with_file_name(&what).to_string_lossy().to_string();
                if !own.iter().any(|f| f.name == path) {
                    own.push(get(&path).map_err(|e| vec![Fault::new(&name, line, format!("{path}: {e}"))])?);
                }
                continue;
            }
            let Some(l) = library::find(&what) else {
                let there = library::names().join(", ");
                return Err(vec![Fault::new(
                    &name,
                    line,
                    say!("there is no library \"{}\"; there are: {}", what, there).to(lang),
                )]);
            };
            if !libs.iter().any(|x| x.name == l.name) {
                libs.push(l.input());
            }
        }
    }
    let mut program = Program::new();
    let lang = own[0].lang;
    libs.append(&mut own);
    program.read(&libs, 0)?;
    Ok(Loaded { program, lang, files: libs.into_iter().map(|f| f.name).collect() })
}
impl Loaded {
    /// Checks the meaning and compiles to the intermediate form.
    pub fn lower(&self) -> Result<lower::Lowered, Vec<Fault>> {
        let p = &self.program;
        let w = Writer { l: self.lang, names: &p.names, parens: false, quoted: false, blocks: false };
        lower::Low::new(p, &self.files, self.lang)
            .run(&|i| w.sentence(&p.sents[i].n).replace('\n', " "))
            .map_err(|es| es.into_iter().map(|(f, l, m)| Fault::new(&self.files[f], l, m.to(self.lang))).collect())
    }
}
