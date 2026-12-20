// File sizes, one way everywhere: "none", "340 KB", "4.2 MB", "37 MB".
export const sizeText = (n: number) => (!n ? 'none' : n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`)
