import FoodForm from '@/components/foods/food-form'
import { API_BASE_URL } from '@/lib/api'

export default function NewFoodPage() {
  const apiBaseUrl = API_BASE_URL

  return (
    <FoodForm
      apiBaseUrl={apiBaseUrl}
      backHref="/recipe-book"
      title="Alapanyag létrehozása"
    />
  )
}
