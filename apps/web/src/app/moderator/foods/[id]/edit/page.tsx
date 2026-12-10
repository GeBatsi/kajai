import FoodEditor from '@/components/foods/food-editor'
import { API_BASE_URL } from '@/lib/api'

export default async function EditFoodPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <FoodEditor
      apiBaseUrl={API_BASE_URL}
      foodId={id}
    />
  )
}
