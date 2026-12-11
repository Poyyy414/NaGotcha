export const ITEM_CATEGORIES = Object.freeze([
  'Electronics',
  'Water Bottle / Tumbler',
  'Wallet & Money',
  'IDs & Cards',
  'Bags & Backpacks',
  'Keys',
  'Clothing & Accessories',
  'Books & School Supplies',
  'Umbrella',
  'Other',
])

export function isItemCategory(value) {
  return ITEM_CATEGORIES.includes(value)
}
