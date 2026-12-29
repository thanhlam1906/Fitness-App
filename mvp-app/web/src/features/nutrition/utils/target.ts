/** Tinh bột là phần calo còn lại sau đạm và béo, làm tròn nửa lên như NutritionTarget.carbOf của máy chủ. Âm khi đạm và béo đã vượt số calo. */
export function carbOf(kcal: number, proteinG: number, fatG: number): number {
  const carb = (kcal - proteinG * 4 - fatG * 9) / 4
  // Math.round làm tròn -0,5 về 0, máy chủ làm tròn ra xa 0: chỉ cần đúng dấu ở phần âm.
  return carb < 0 ? -Math.round(-carb) : Math.round(carb)
}
