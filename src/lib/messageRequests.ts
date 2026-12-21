import type { ContactEntry, InboxItem } from '../types/chat';
import type { DeviceState } from './deviceStore';

/**
 * A direct chat counts as a "message request" when someone who is not in your
 * contacts messaged you first and you have not accepted or replied yet.
 * Requests stay out of the main list, never send read receipts, and keep their
 * media hidden until accepted — the main fix for spam and scam messages.
 */
export function isMessageRequest(
  item: InboxItem | null | undefined,
  contacts: ContactEntry[],
  device: Pick<DeviceState, 'messageRequestsEnabled' | 'acceptedPeerUids' | 'requestsSeeded'>,
  myUid: string,
): boolean {
  if (!item || item.type !== 'direct' || !item.peerUid) return false;
  if (!device.messageRequestsEnabled || !device.requestsSeeded) return false;
  if (item.peerUid === myUid) return false;
  if (item.lastMessageSenderId === myUid) return false;
  if (!item.lastMessageSenderId) return false;
  if (device.acceptedPeerUids.includes(item.peerUid)) return false;
  if (contacts.some((c) => c.contactUid === item.peerUid)) return false;
  return true;
}
