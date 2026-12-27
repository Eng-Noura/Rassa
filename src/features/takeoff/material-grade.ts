// The part stores one string ("S235JR"); the window shows it as Material + Grade.
export const MATERIALS = ["S235", "S275", "S355"];
export const GRADES = ["JR", "J0", "J2"];

export function splitMaterial(value: string): { material: string; grade: string } {
  const material = MATERIALS.find((m) => value.startsWith(m) && (value === m || GRADES.includes(value.slice(m.length))));
  return material ? { material, grade: value.slice(material.length) } : { material: value, grade: "" };
}
