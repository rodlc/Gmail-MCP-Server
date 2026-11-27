import { gmail_v1 } from 'googleapis';

interface ReplyArgs {
    threadId?: string;
    inReplyTo?: string;
    references?: string;
}

function header(message: gmail_v1.Schema$Message, name: string): string | undefined {
    return message.payload?.headers?.find(h => h.name?.toLowerCase() === name.toLowerCase())?.value ?? undefined;
}

function replyTo(parent: gmail_v1.Schema$Message): { inReplyTo?: string; references?: string } {
    const parentMsgId = header(parent, 'Message-ID');
    if (!parentMsgId) return {};
    return {
        inReplyTo: parentMsgId,
        references: [header(parent, 'References'), parentMsgId].filter(Boolean).join(' '),
    };
}

export async function resolveReplyHeaders<T extends ReplyArgs>(gmail: gmail_v1.Gmail, args: T): Promise<T> {
    if (!args.threadId || args.inReplyTo) return args;

    const thread = await gmail.users.threads.get({
        userId: 'me',
        id: args.threadId,
        format: 'METADATA',
        metadataHeaders: ['Message-ID', 'References'],
    });
    // A draft is never the parent: replying to it hides the new draft from the thread view
    const messages = (thread.data.messages || []).filter(m => !m.labelIds?.includes('DRAFT'));
    if (messages.length === 0) return args;
    return { ...args, ...replyTo(messages[messages.length - 1]) };
}
