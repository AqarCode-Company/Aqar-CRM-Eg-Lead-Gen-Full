import { callApi } from '@aqar/api-client';

export type Channel = 'whatsapp' | 'messenger' | 'instagram' | 'telegram';
export interface Bot { id: string; channel: Channel; name: string; channel_account_id: string | null; enabled: boolean }
export interface BotAccount { id: string; channel: Channel; display_name: string | null; status: string; onboarding_state?: string | null; display_number?: string | null }
export interface MetaChatbotAccount { id: string; channel: 'messenger' | 'instagram'; display_name: string | null }
export interface BotAnswer { id: string; question: string; answer: string }
export interface BotConversation { id: string; display_name: string | null; external_contact: string;
  needs_human: boolean; bot_paused: boolean; window_expires_at: string | null; updated_at: string; reason: string | null }
export interface BotMessage { id: string; direction: 'in' | 'out'; kind: string; body: string | null; received_at: string;
  provider_identity_missing?: boolean; delivery_status: string | null; decision: string | null; reason: string | null; delivery: string | null }
export interface TestDecision { kind: 'answer' | 'clarify' | 'handoff' | 'hold'; lowConfidence: number; reply?: string; reason?: string }
export const chatbotList = (signal?: AbortSignal) => callApi<{ bots: Bot[]; accounts: BotAccount[]; socialAccounts: MetaChatbotAccount[] }>('chatbot-list', {}, signal);
export const chatbotSave = (input: { id?: string; name: string; channel: Channel; accountId: string | null; enabled: boolean }) => callApi<{ id: string }>('chatbot-save', input);
export const chatbotDetails = (botId: string, signal?: AbortSignal) => callApi<{ answers: BotAnswer[]; conversations: BotConversation[] }>('chatbot-details', { botId }, signal);
export const chatbotAnswerSave = (input: { botId: string; id?: string; question: string; answer: string }) => callApi('chatbot-answer-save', input);
export const chatbotAnswerDelete = (botId: string, id: string) => callApi('chatbot-answer-delete', { botId, id });
export const chatbotTest = (botId: string, text: string, previousMisses: number) => callApi<{ decision: TestDecision }>('chatbot-test', { botId, text, previousMisses });
export const chatbotThread = (botId: string, conversationId: string, signal?: AbortSignal) => callApi<{ messages: BotMessage[] }>('chatbot-thread', { botId, conversationId }, signal);
export const chatbotResume = (botId: string, conversationId: string) => callApi('chatbot-resume', { botId, conversationId });
export const chatbotStaffSend = (botId: string, conversationId: string, requestId: string, text: string) =>
  callApi('chatbot-staff-send', { botId, conversationId, requestId, text });

export const chatbotWhatsappConnect = (input: { phoneNumberId: string; wabaId: string; accessToken: string }) =>
  callApi<{ id: string; status: 'pending'; onboardingState: 'awaiting_webhook' }>('chatbot-whatsapp-connect', input);

export const chatbotLinkMeta = (channel: MetaChatbotAccount['channel'], socialAccountId: string) =>
  callApi<{ id: string; status: string }>('chatbot-meta-link', { channel, socialAccountId });

export const chatbotTelegramConnect = (token: string) =>
  callApi<{ id: string; status: 'pending' }>('chatbot-telegram-connect', { token });
