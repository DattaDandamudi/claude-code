// Colour-vision-deficiency correction (daltonisation), as one linear-RGB matrix.
// Work out what a dichromat loses, and add that loss back in channels they can see: red-green confusions become brightness and blue-yellow differences, blue-yellow confusions become red-green ones.
// Greys are left exactly alone. This is a correction, not a simulation.
//   protan, deutan   projection in LMS cone space (Vienot, Brettel, Mollon 1999), loss redistributed as in Fidaner et al. 2005
//   tritan           a single LMS plane is a poor model there; the matrix of Machado, Oliveira, Fernandes 2009 (severity 1), itself derived in opponent space from the cone responses
const mul = (A, B) => { const r = new Array(9).fill(0); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i * 3 + j] += A[i * 3 + k] * B[k * 3 + j]; return r; };
const inv = (m) => { const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C; return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((x) => x / D); };
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], LMS = [17.8824, 43.5161, 4.11935, 3.45565, 27.1554, 3.86714, 0.0299566, 0.184309, 1.46709], RGB = inv(LMS);
const LOSS = { protan: [0, 2.02344, -2.52581, 0, 1, 0, 0, 0, 1], deutan: [1, 0, 0, 0.494207, 0, 1.24827, 0, 0, 1] };
const TRITAN = [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.303900];
const SHIFT = { protan: [0, 0, 0, 0.7, 1, 0, 0.7, 0, 1], deutan: [1, 0.7, 0, 0, 0, 0, 0, 0.7, 1], tritan: [1, 0, 0.7, 0, 1, 0.15, 0, 0, 0] };
/** What the eye sees: for tests and for a preview in the options screen. Row-major 3x3 on linear RGB. */
export const simulate = (kind) => (kind === 'tritan' ? TRITAN.slice() : LOSS[kind] ? mul(RGB, mul(LOSS[kind], LMS)) : I.slice());
/** The correction, row-major 3x3 on linear RGB. strength 0..1. */
export function daltonise(kind, strength = 1) { if (!SHIFT[kind] || strength <= 0) return I.slice(); const S = simulate(kind), E = mul(SHIFT[kind], I.map((x, i) => x - S[i])); return I.map((x, i) => x + E[i] * strength); }
