import axios from 'axios'
import type { ActivityLevel, GoalType, UserProfile } from '@kajai/types'

// A NestJS ValidationPipe egy string[]-t ad vissza `message` mezőben,
// egyéb hibáknál (pl. 500) egyetlen stringet – ezt egységesítjük a UI számára.
export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.message
    if (Array.isArray(message)) return message.join(' ')
    if (typeof message === 'string') return message
  }
  return fallback
}

// Browser-side base for every API call: this app's own origin, proxied to the API by the rewrite in
// next.config.mjs, so the session cookie reaches the API in every environment (KAI-91).
export const API_BASE_URL = '/backend'

export const apiClient = axios.create({
  baseURL: `${API_BASE_URL}/api`,
  withCredentials: true,
})

export interface UpdateProfileInput {
  gender?: string
  dateOfBirth?: string
  heightCm?: number
  weightKg?: number
  bodyFatPct?: number
  activityLevel?: ActivityLevel
  goalType?: GoalType
}

export async function getMyProfile(): Promise<UserProfile> {
  const { data } = await apiClient.get<UserProfile>('/users/me/profile')
  return data
}

export async function updateMyProfile(input: UpdateProfileInput): Promise<UserProfile> {
  const { data } = await apiClient.patch<UserProfile>('/users/me/profile', input)
  return data
}

export interface NutritionPreview {
  tdeeKcal: number
  dailyKcal: number
  proteinG: number
  carbsG: number
  fatG: number
}

// Mentés nélkül kiszámolja a keretet; null, ha még hiányzik kötelező adat.
export async function previewMyProfile(input: UpdateProfileInput): Promise<NutritionPreview | null> {
  const { data } = await apiClient.post<NutritionPreview | ''>('/users/me/profile/preview', input)
  return data || null
}
