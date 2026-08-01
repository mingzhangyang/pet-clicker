import type {ModerationQueueMessage} from '../shared/types';
import {processModerationMessage} from './community/moderation';
import {isUuid} from './validation';

const MODERATION_DLQ = 'pet-moderation-dlq';

async function drainModerationDlq(
  batch: MessageBatch<ModerationQueueMessage>,
  env: Env,
): Promise<void> {
  const petIds: string[] = [];
  for (const message of batch.messages) {
    if (isUuid(message.body.petId)) petIds.push(message.body.petId);
    console.error(JSON.stringify({
      level: 'error',
      message: 'moderation_message_dead_lettered',
      queueMessageId: message.id,
      petId: message.body.petId,
      type: message.body.type,
    }));
    message.ack();
  }
  if (petIds.length === 0) return;

  const list = petIds.join('\n');
  try {
    await env.REVIEW_EMAIL.send({
      to: env.REVIEW_DESTINATION,
      from: {email: env.REVIEW_SENDER, name: 'Pet Clicker Review'},
      subject: `Moderation failed for ${petIds.length} pet submission(s)`,
      text:
        'These pets could not be moderated after every retry and are still ' +
        `waiting:\n\n${list}\n\nThey stay unpublished and are deleted by the ` +
        'cleanup sweep within seven days unless someone intervenes.',
      html:
        '<h1>Moderation failed</h1><p>These pets could not be moderated after ' +
        `every retry and are still waiting:</p><pre>${list}</pre>` +
        '<p>They stay unpublished and are deleted by the cleanup sweep within ' +
        'seven days unless someone intervenes.</p>',
    });
  } catch (error) {
    console.error(JSON.stringify({
      level: 'error',
      message: 'moderation_dlq_alert_failed',
      pets: petIds.length,
      error: error instanceof Error ? error.message : String(error),
    }));
  }
}

export async function handleModerationQueue(
  batch: MessageBatch<ModerationQueueMessage>,
  env: Env,
): Promise<void> {
  if (batch.queue === MODERATION_DLQ) {
    await drainModerationDlq(batch, env);
    return;
  }
  for (const message of batch.messages) {
    try {
      await processModerationMessage(message.body, env);
      message.ack();
    } catch (error) {
      console.error(JSON.stringify({
        level: 'error',
        message: 'moderation_queue_failed',
        queueMessageId: message.id,
        petId: message.body.petId,
        attempt: message.attempts,
        error: error instanceof Error ? error.message : String(error),
      }));
      message.retry({
        delaySeconds: Math.min(30 * 2 ** message.attempts, 15 * 60),
      });
    }
  }
}
