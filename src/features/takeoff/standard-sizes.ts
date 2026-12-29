// Stock sizes offered in Add Part (mm). Every one can still be typed over.

/** Carbon steel pipe to ASME B36.10M: DN, NPS, outside diameter, wall of Schedule 40 and 80. */
export const PIPES: [number, string, number, number, number][] = [
  [15, "1/2", 21.3, 2.77, 3.73], [20, "3/4", 26.7, 2.87, 3.91], [25, "1", 33.4, 3.38, 4.55], [32, "1 1/4", 42.2, 3.56, 4.85],
  [40, "1 1/2", 48.3, 3.68, 5.08], [50, "2", 60.3, 3.91, 5.54], [65, "2 1/2", 73, 5.16, 7.01], [80, "3", 88.9, 5.49, 7.62],
  [100, "4", 114.3, 6.02, 8.56], [125, "5", 141.3, 6.55, 9.53], [150, "6", 168.3, 7.11, 10.97], [200, "8", 219.1, 8.18, 12.7],
  [250, "10", 273.1, 9.27, 15.09], [300, "12", 323.9, 10.31, 17.48],
];
/** kg per metre of steel pipe (7850 kg/m³). */
export const pipeKgPerM = (od: number, wall: number) => Math.PI * (od - wall) * wall * 0.00785;

export const ROD_SIZES = [8, 10, 12, 16, 20, 25, 32, 40, 50];
export const SQUARE_SIZES = [10, 12, 16, 20, 25, 30, 40, 50];
/** Width × thickness */
export const FLAT_SIZES: [number, number][] = [[20, 3], [25, 3], [30, 3], [40, 4], [50, 5], [60, 6], [80, 8], [100, 10]];
