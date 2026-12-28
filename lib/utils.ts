// cn() — concaténation conditionnelle de classes (API compatible clsx).
// Volontairement sans `clsx` ni `tailwind-merge` : suffit à l'usage actuel
// (components/brand/Logo.tsx, aucune fusion de classes contraires).

export type ClassValue =
  | string
  | number
  | null
  | false
  | undefined
  | ClassValue[];

export function cn(...inputs: ClassValue[]): string {
  const out: string[] = [];
  const walk = (v: ClassValue): void => {
    if (!v) return;
    if (Array.isArray(v)) {
      v.forEach(walk);
      return;
    }
    out.push(String(v));
  };
  inputs.forEach(walk);
  return out.join(" ");
}
