import {GLOBAL_OBJECT_NAME} from '../click-object';

export async function invalidatePublicPet(
  petId: string,
  env: Pick<Env, 'PUBLIC_BASE_URL' | 'PET_CLICKER'>,
): Promise<void> {
  try {
    const baseUrl = new URL(env.PUBLIC_BASE_URL);
    await Promise.all([
      env.PET_CLICKER.getByName(GLOBAL_OBJECT_NAME).invalidatePet(petId),
      caches.default.delete(
        new Request(new URL(`/api/pets/${encodeURIComponent(petId)}/image`, baseUrl)),
      ),
      caches.default.delete(
        new Request(
          new URL(`/api/pets/${encodeURIComponent(petId)}/share-image`, baseUrl),
        ),
      ),
    ]);
  } catch (error) {
    console.error(JSON.stringify({
      level: 'error',
      message: 'public_pet_cache_invalidate_failed',
      petId,
      error: error instanceof Error ? error.message : String(error),
    }));
  }
}

export async function announcePetPublished(
  petId: string,
  env: Pick<Env, 'PET_CLICKER'>,
): Promise<void> {
  try {
    await env.PET_CLICKER.getByName(GLOBAL_OBJECT_NAME).notifyPetPublished(petId);
  } catch (error) {
    console.error(JSON.stringify({
      level: 'error',
      message: 'pet_published_notify_failed',
      petId,
      error: error instanceof Error ? error.message : String(error),
    }));
  }
}
