import FoodHistory from '@/components/foods/food-history'
import { API_BASE_URL } from '@/lib/api'

export default async function FoodHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <FoodHistory
      apiBaseUrl={API_BASE_URL}
      foodId={id}
    />
  )
}
