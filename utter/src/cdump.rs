//! The intermediate form as C++, for clang. Not part of the normal way to a program: it gives the optimizer and
//! the machine-code generator an independent check, and something to be compared with for speed.
use crate::ir::*;
use std::fmt::Write;

const HEAD: &str = "typedef float F __attribute__((ext_vector_type(16)));typedef int I __attribute__((ext_vector_type(16)));typedef double D8 __attribute__((ext_vector_type(8)));typedef float F8 __attribute__((ext_vector_type(8)));typedef long L8 __attribute__((ext_vector_type(8)));
typedef I M;typedef double D;typedef float S;typedef long L;typedef F Fu __attribute__((aligned(4)));typedef I Iu __attribute__((aligned(4)));typedef D Du __attribute__((may_alias));typedef S Su __attribute__((may_alias));typedef L Lu __attribute__((may_alias));
template<class T>static inline T ld(L a){T v;__builtin_memcpy(&v,(void*)a,sizeof v);return v;}template<class T>static inline void st(L a,T v){__builtin_memcpy((void*)a,&v,sizeof v);}
static inline F sel(M c,F a,F b){return(F)((c&(I)a)|(~c&(I)b));}static inline I sel(M c,I a,I b){return(c&a)|(~c&b);}static inline D sel(L c,D a,D b){return c?a:b;}static inline S sel(L c,S a,S b){return c?a:b;}static inline L sel(L c,L a,L b){return c?a:b;}
static inline F mi(F a,F b){return sel(a<b,a,b);}static inline F ma(F a,F b){return sel(a>b,a,b);}static inline I mi(I a,I b){return sel(a<b,a,b);}static inline I ma(I a,I b){return sel(a>b,a,b);}template<class T>static inline T mi(T a,T b){return a<b?a:b;}template<class T>static inline T ma(T a,T b){return a>b?a:b;}
static inline F ab(F a){return(F)((I)a&0x7fffffff);}static inline D ab(D a){return __builtin_fabs(a);}static inline S ab(S a){return __builtin_fabsf(a);}
static inline L bits(M m){unsigned r=0;for(int i=0;i<16;i++)r|=(unsigned)(m[i]<0)<<i;return r;}static inline S hsum(F v){F8 a=v.lo+v.hi;auto b=a.lo+a.hi;auto c=b.lo+b.hi;return c.x+c.y;}
static inline L fix(F v){L r=0;for(int i=0;i<16;i++){double d=(double)v[i]*1048576.0;d=d<1125899906842624.0?d:1125899906842624.0;d=d>-1125899906842624.0?d:-1125899906842624.0;r+=(L)d;}return r;}
static inline F gather(L b,I i,L s){F r;for(int k=0;k<16;k++)r[k]=ld<S>(b+(L)i[k]*s);return r;}static inline S fb(unsigned v){return __builtin_bit_cast(S,v);}static inline D db(unsigned long v){return __builtin_bit_cast(D,v);}
";
fn ty(t: Ty) -> &'static str {
    match t {
        Ty::W => unreachable!("only made on the way to machine code"),
        Ty::F => "F",
        Ty::I => "I",
        Ty::M => "M",
        Ty::D => "D",
        Ty::S => "S",
        Ty::L => "L",
        Ty::Void => "void",
    }
}
/// `name` gives the C++ expression for the address of a symbol.
pub fn dump(funcs: &[Func], name: &dyn Fn(u32) -> String) -> String {
    let mut o = String::from(HEAD);
    // The first result is returned; any others are left in `more`.
    let _ = writeln!(o, "alignas(64) static thread_local char more[16][64];");
    let rets = |f: &[Ty]| f.first().map_or("void", |t| ty(*t));
    let mut seen = std::collections::BTreeSet::new();
    for f in funcs {
        let args: Vec<&str> = f.params.iter().map(|p| ty(f.vals[*p as usize].ty)).collect();
        let _ = writeln!(o, "extern \"C\" {} {}({});", rets(&f.ret), name(f.sym), args.join(","));
        seen.insert(f.sym);
    }
    for f in funcs {
        for k in &f.blocks {
            for v in &k.ins {
                let x = &f.vals[*v as usize];
                if x.op == Op::Call && seen.insert(x.sym) {
                    let args: Vec<&str> = f.calls[x.imm as usize].args.iter().map(|p| ty(f.vals[*p as usize].ty)).collect();
                    let _ = writeln!(o, "extern \"C\" {} {}({});", ty(x.ty), name(x.sym), args.join(","));
                }
            }
        }
    }
    for x in funcs.iter().flat_map(|f| &f.vals) {
        if (x.op == Op::Addr || x.is_mem()) && x.sym != NONE && seen.insert(x.sym) {
            let _ = writeln!(o, "extern \"C\" char {}[];", name(x.sym));
        }
    }
    for f in funcs {
        func(f, name, &mut o);
    }
    o
}
fn func(f: &Func, name: &dyn Fn(u32) -> String, o: &mut String) {
    let args: Vec<String> = f.params.iter().map(|p| format!("{} v{p}", ty(f.vals[*p as usize].ty))).collect();
    let _ = writeln!(o, "// {}\n{} {}({}) {{", f.name, f.ret.first().map_or("void", |t| ty(*t)), name(f.sym), args.join(","));
    for (i, s) in f.slots.iter().enumerate() {
        let _ = writeln!(o, "alignas(64) char slot{i}[{s}];");
    }
    let free = |v: V| {
        let x = &f.vals[v as usize];
        match (x.op, x.ty) {
            (Op::Const, Ty::F) => format!("F(fb({}u))", x.imm as u32),
            (Op::Const, Ty::I) => format!("I({})", x.imm as i32),
            (Op::Const, Ty::M) => format!("M({})", if x.imm != 0 { -1 } else { 0 }),
            (Op::Const, Ty::D) => format!("db({}ul)", x.imm as u64),
            (Op::Const, Ty::S) => format!("fb({}u)", x.imm as u32),
            (Op::Const, _) => format!("L({}ul)", x.imm as u64),
            (Op::Iota, _) => format!("(I{{0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15}}+{})", x.imm),
            (Op::Addr, _) => format!("(L({})+{})", name(x.sym), x.imm),
            (Op::Slot, _) => format!("L(slot{})", x.sym),
            _ => format!("v{v}"),
        }
    };
    for (b, k) in f.blocks.iter().enumerate() {
        for v in k.params.iter().chain(k.ins.iter()) {
            let x = &f.vals[*v as usize];
            if x.ty != Ty::Void {
                let _ = write!(o, "{} v{v};", ty(x.ty));
            }
        }
        let _ = b;
    }
    for (b, k) in f.blocks.iter().enumerate() {
        let _ = writeln!(o, "\nb{b}: ;");
        for v in &k.ins {
            let x = &f.vals[*v as usize];
            let a = |i: usize| free(x.a[i]);
            let mem = || {
                let mut s = format!("L({})", x.imm);
                if x.sym != NONE {
                    s += &format!("+L({})", name(x.sym));
                }
                if x.a[0] != NONE {
                    s += &format!("+{}", a(0));
                }
                if x.a[1] != NONE && x.op != Op::Gather {
                    s += &format!("+{}*{}", a(1), x.scale);
                }
                s
            };
            let two = |s: &str| format!("({}{s}{})", a(0), a(1));
            let e = match x.op {
                Op::Add => two("+"),
                Op::Sub => two("-"),
                Op::Mul => two("*"),
                Op::Div => two("/"),
                Op::Lt => two("<"),
                Op::Le => two("<="),
                Op::Eq => two("=="),
                Op::Ne => two("!="),
                Op::And if x.ty != Ty::F => two("&"),
                Op::Or if x.ty != Ty::F => two("|"),
                Op::Xor if x.ty != Ty::F => two("^"),
                Op::And => format!("(F)((I){}&(I){})", a(0), a(1)),
                Op::Or => format!("(F)((I){}|(I){})", a(0), a(1)),
                Op::Xor => format!("(F)((I){}^(I){})", a(0), a(1)),
                Op::Below => format!("((unsigned long){}<(unsigned long){})", a(0), a(1)),
                Op::Min => format!("mi({},{})", a(0), a(1)),
                Op::Max => format!("ma({},{})", a(0), a(1)),
                Op::Sqrt => format!("__builtin_elementwise_sqrt({})", a(0)),
                Op::Floor => format!("__builtin_elementwise_floor({})", a(0)),
                Op::Abs => format!("ab({})", a(0)),
                Op::Neg => format!("-{}", a(0)),
                Op::Not => format!("~{}", a(0)),
                Op::Shl if x.ty == Ty::L => format!("L((unsigned long){}<<{})", a(0), x.imm),
                Op::Shr if x.ty == Ty::L => format!("L((unsigned long){}>>{})", a(0), x.imm),
                Op::Shl => format!("({}<<{})", a(0), x.imm),
                Op::Shr => format!("(I)((unsigned __attribute__((ext_vector_type(16)))){}>>{})", a(0), x.imm),
                Op::Sar => format!("({}>>{})", a(0), x.imm),
                Op::Sel => format!("sel({},{},{})", a(0), a(1), a(2)),
                Op::Cvt if x.imm == 1 => format!("({}){}", ty(x.ty), a(0)),
                Op::Cvt if matches!(x.ty, Ty::F | Ty::I) => format!("__builtin_convertvector({},{})", a(0), ty(x.ty)),
                Op::Cvt => format!("({}){}", ty(x.ty), a(0)),
                Op::Splat => format!("{}(({}){})", ty(x.ty), if x.ty == Ty::F { "S" } else { "int" }, a(0)),
                Op::Lane0 => format!("({}).x", a(0)),
                Op::Bits => format!("bits({})", a(0)),
                Op::HSum => format!("hsum({})", a(0)),
                Op::FixSum => format!("fix({})", a(0)),
                Op::Load => format!("ld<{}>({})", ty(x.ty), mem()),
                Op::Load32 => format!("(L)ld<int>({})", mem()),
                Op::Load8 => format!("(L)ld<unsigned char>({})", mem()),
                Op::LoadSplat => format!("F(ld<S>({}))", mem()),
                Op::Gather => format!("gather({},{},{})", mem(), a(1), x.scale),
                Op::Store => format!("st<{}>({},{})", ty(f.vals[x.a[2] as usize].ty), mem(), a(2)),
                Op::AtomicAdd => format!("__atomic_fetch_add((L*)({}),{},5)", mem(), a(2)),
                Op::Call => format!(
                    "{}({})",
                    name(x.sym),
                    f.calls[x.imm as usize].args.iter().map(|v| free(*v)).collect::<Vec<_>>().join(",")
                ),
                Op::Res => format!("ld<{}>((L)more[{}])", ty(x.ty), x.imm),
                Op::Sp => "L(__builtin_frame_address(0))".into(),
                o => panic!("{o:?} has no C++ form"),
            };
            if x.ty == Ty::Void {
                let _ = writeln!(o, "{e};");
            } else {
                let _ = writeln!(o, "v{v}={e};");
            }
        }
        let jump = |t: B, a: &[V]| {
            let p = &f.blocks[t].params;
            let take: String = p.iter().zip(a).map(|(p, v)| format!("auto t{p}={};", free(*v))).collect();
            let give: String = p.iter().map(|p| format!("v{p}=t{p};")).collect();
            format!("{{{take}{give}goto b{t};}}")
        };
        let _ = writeln!(
            o,
            "{}",
            match &k.term {
                Term::Jmp(t, a) => jump(*t, a),
                Term::Br(c, t, e) => format!("if({})goto b{t};else goto b{e};", free(*c)),
                Term::Ret(a) => {
                    let more = a.iter().enumerate().skip(1).map(|(i, v)| format!("st((L)more[{i}],{});", free(*v)));
                    format!("{}return {};", more.collect::<String>(), a.first().map_or(String::new(), |v| free(*v)))
                }
                Term::Dead => "__builtin_unreachable();".into(),
                Term::None => panic!("open block"),
            }
        );
    }
    o.push_str("}\n");
}
