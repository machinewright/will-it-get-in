// Spec-sheet numbers (metres); the sources are listed on the car page under "Where the car numbers come from".
export const CARS = {
  yaris: { L: 3.94, W: 1.745, B: 2.56, F: 0.79, D: 10.4, note: 'Toyota UK 2025 sheet: 1.745 m wide without mirrors (with mirrors not given); turning circle = 2 × the 5.2 m tyre radius.' },
  corolla: { L: 4.37, W: 1.79, B: 2.64, F: 0.935, D: 10.8, note: 'Toyota UK 2026 sheet: 1.79 m wide without mirrors (with mirrors not given); turning circle = 2 × the 5.4 m tyre radius (17/18 in wheels).' },
  modely: { L: 4.797, W: 1.92, B: 2.89, F: 0.896, D: 12.13, note: 'Tesla manual: 1.92 m wide without mirrors, 1.98 m with them folded, 2.13 m with them out.' },
  xc90: { L: 4.953, W: 1.958, B: 2.984, F: 0.89, D: 12.1, note: 'Volvo MY2025 sheet: 1.93–1.96 m wide without mirrors, 2.01 m folded, 2.14 m out; turning circle 11.9–12.1 m kerb to kerb (larger value used).' },
  f150: { L: 5.893, W: 2.029, B: 3.693, F: 0.95, D: 14.57, note: 'Ford 2026 sheet (inches and feet, converted): 2.03 m wide without mirrors, 2.12 m folded, 2.43 m out.' },
};
export const CAR_IDS = [['cL', 'L'], ['cW', 'W'], ['cB', 'B'], ['cF', 'F'], ['cD', 'D']];
