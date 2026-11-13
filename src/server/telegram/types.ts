/** Minimal Bot API update shapes the bot reads (Bot API 10.4). */

export interface TgUser {
  id: number
  is_bot?: boolean
  first_name?: string
  username?: string
  language_code?: string
}

export interface TgPhotoSize {
  file_id: string
  width: number
  height: number
  file_size?: number
}

export interface TgDocument {
  file_id: string
  file_name?: string
  mime_type?: string
  file_size?: number
}

export interface TgMessage {
  message_id: number
  from?: TgUser
  chat: { id: number; type: string }
  text?: string
  caption?: string
  photo?: TgPhotoSize[]
  document?: TgDocument
  contact?: { phone_number: string; user_id?: number }
}

export interface TgCallbackQuery {
  id: string
  from: TgUser
  message?: TgMessage
  data?: string
}

export interface TgWidgetQuery {
  id: string
  from: TgUser
  chat?: { id: number; type: string }
  message_id?: number
  data?: string
}

export interface TgUpdate {
  update_id: number
  message?: TgMessage
  callback_query?: TgCallbackQuery
  widget_query?: TgWidgetQuery
}
