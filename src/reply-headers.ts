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

function isReaction(part: gmail_v1.Schema$MessagePart | undefined): boolean {
    if (!part) return false;
    if (part.mimeType === 'text/vnd.google.email-reaction+json') return true;
    return (part.parts || []).some(isReaction);
}

async function replyToGmailMessage(gmail: gmail_v1.Gmail, id: string): Promise<{ inReplyTo?: string; references?: string }> {
    let parent: gmail_v1.Schema$Message;
    try {
        const response = await gmail.users.messages.get({
            userId: 'me',
            id,
            format: 'METADATA',
            metadataHeaders: ['Message-ID', 'References'],
        });
        parent = response.data;
    } catch (error: any) {
        throw new Error(`inReplyTo ${id} is neither an RFC Message-ID nor a readable Gmail message ID: ${error.message}`);
    }
    const headers = replyTo(parent);
    if (!headers.inReplyTo) throw new Error(`Gmail message ${id} given as inReplyTo has no Message-ID header`);
    return headers;
}

export async function resolveReplyHeaders<T extends ReplyArgs>(gmail: gmail_v1.Gmail, args: T): Promise<T> {
    if (args.inReplyTo?.includes('@')) return args;
    if (args.inReplyTo) return { ...args, ...await replyToGmailMessage(gmail, args.inReplyTo) };
    if (!args.threadId) return args;

    const thread = await gmail.users.threads.get({
        userId: 'me',
        id: args.threadId,
        format: 'FULL',
    });
    // Neither a draft nor a reaction is a parent: a draft replying to one is hidden from the thread view
    const messages = (thread.data.messages || []).filter(m => !m.labelIds?.includes('DRAFT') && !isReaction(m.payload));
    if (messages.length === 0) return args;
    return { ...args, ...replyTo(messages[messages.length - 1]) };
}
