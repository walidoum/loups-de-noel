import narration from './narration.json'
// Remplacer une vidéo : déposer un MP4 (H.264, 16/9) du même nom dans public/media.
export const mediaUrl = (id: string) => `${import.meta.env.BASE_URL}media/${id}.mp4`
export const posterUrl = (id: string) => `${import.meta.env.BASE_URL}media/${id}.jpg`
export const voiceUrl = (id: string) => `${import.meta.env.BASE_URL}voix/${id}.mp3`
export const mediaTitle = (id: string) => (narration as Record<string, { title: string }>)[id]?.title ?? id
