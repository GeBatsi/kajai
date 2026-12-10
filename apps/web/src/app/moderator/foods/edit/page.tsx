import FoodPicker from '@/components/foods/food-picker'
import { API_BASE_URL } from '@/lib/api'

export default function PickFoodPage() {
  return <FoodPicker apiBaseUrl={API_BASE_URL} />
}
