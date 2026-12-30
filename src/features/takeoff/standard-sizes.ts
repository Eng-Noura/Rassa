// Stock sizes offered in Add Part (mm). Every one can still be typed over.

export { PIPES, type PipeSize, type PipeWall } from "./pipe-sizes";
/** kg per metre of steel pipe (7850 kg/m³). */
export const pipeKgPerM = (od: number, wall: number) => Math.PI * (od - wall) * wall * 0.00785;

export const ROD_SIZES = [8, 10, 12, 16, 20, 25, 32, 40, 50];
export const SQUARE_SIZES = [10, 12, 16, 20, 25, 30, 40, 50];
/** Width × thickness */
export const FLAT_SIZES: [number, number][] = [[20, 3], [25, 3], [30, 3], [40, 4], [50, 5], [60, 6], [80, 8], [100, 10]];
