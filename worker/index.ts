import type {ModerationQueueMessage} from '../shared/types';
import {PetClicker} from './pet-clicker';
import {handleModerationQueue} from './queue-handler';
import {routeRequest} from './router';
import {handleScheduled} from './scheduled-handler';

export {PetClicker};

export default {
  fetch: routeRequest,
  queue: handleModerationQueue,
  scheduled: handleScheduled,
} satisfies ExportedHandler<Env, ModerationQueueMessage>;
