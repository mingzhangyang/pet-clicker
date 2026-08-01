import {handleClick, handleStream} from './click-api';
import {communityConfig} from './community/config';
import {handlePetMap, handleRandomPet} from './community/discovery';
import {
  handlePetShareImage,
  handlePublicPetDetail,
  handlePublicPetImage,
} from './community/images';
import {handlePetReport} from './community/moderation';
import {
  handleReviewImage,
  handleReviewResolution,
  handleReviewSession,
} from './community/review';
import {
  handleMyPet,
  handleMyPetImage,
  handlePetUpload,
} from './community/submissions';
import {jsonError} from './http';
import {handleLocationResolve} from './locations';
import {handlePetPage} from './pet-page';
import {handleProductMetric} from './product-analytics';
import {enforceRateLimit} from './rate-limit';
import {isUuid} from './validation';

export async function routeRequest(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
const url = new URL(request.url);

try {
  if (url.pathname === '/api/config' && request.method === 'GET') {
    return Response.json(communityConfig(env), {
      headers: {'Cache-Control': 'no-store'},
    });
  }

  if (url.pathname === '/api/click') {
    return await handleClick(request, env);
  }

  if (url.pathname === '/api/metrics') {
    if (request.method === 'POST') {
      const limited = await enforceRateLimit(
        request,
        env.METRICS_RATE_LIMITER,
        'metrics',
        60,
      );
      if (limited) {
        return limited;
      }
    }
    return await handleProductMetric(request, env);
  }

  if (url.pathname === '/api/stream') {
    const limited = await enforceRateLimit(
      request,
      env.STREAM_RATE_LIMITER,
      'stream',
      60,
    );
    if (limited) {
      return limited;
    }
    return await handleStream(request, env);
  }

  if (url.pathname === '/api/locations/resolve') {
    if (request.method === 'POST') {
      const limited = await enforceRateLimit(
        request,
        env.LOCATION_RATE_LIMITER,
        'location',
        60,
      );
      if (limited) return limited;
    }
    return await handleLocationResolve(request, env);
  }

  if (url.pathname === '/api/pets') {
    if (request.method === 'POST') {
      const limited = await enforceRateLimit(
        request,
        env.UPLOAD_RATE_LIMITER,
        'upload',
        60,
      );
      if (limited) {
        return limited;
      }
    }
    return await handlePetUpload(request, env);
  }

  if (url.pathname === '/api/pets/random') {
    const limited = await enforceRateLimit(
      request,
      env.BROWSE_RATE_LIMITER,
      'browse',
      60,
    );
    if (limited) {
      return limited;
    }
    return await handleRandomPet(request, env);
  }

  if (url.pathname === '/api/pets/map') {
    const limited = await enforceRateLimit(
      request,
      env.MAP_RATE_LIMITER,
      'map',
      60,
    );
    if (limited) {
      return limited;
    }
    return await handlePetMap(request, env, ctx);
  }

  if (url.pathname === '/api/my-pet') {
    const limited = await enforceRateLimit(
      request,
      env.PRIVATE_READ_RATE_LIMITER,
      'private-read',
      60,
    );
    if (limited) return limited;
    return await handleMyPet(request, env);
  }

  if (url.pathname === '/api/my-pet/image') {
    const limited = await enforceRateLimit(
      request,
      env.PRIVATE_READ_RATE_LIMITER,
      'private-read',
      60,
    );
    if (limited) return limited;
    return await handleMyPetImage(request, env);
  }

  if (url.pathname === '/api/review/session') {
    const limited = await enforceRateLimit(
      request,
      env.PRIVATE_READ_RATE_LIMITER,
      'private-read',
      60,
    );
    if (limited) return limited;
    return await handleReviewSession(request, env);
  }

  if (url.pathname === '/api/review/image') {
    const limited = await enforceRateLimit(
      request,
      env.PRIVATE_READ_RATE_LIMITER,
      'private-read',
      60,
    );
    if (limited) return limited;
    return await handleReviewImage(request, env);
  }

  if (url.pathname === '/api/review/resolve') {
    const limited = await enforceRateLimit(
      request,
      env.PRIVATE_READ_RATE_LIMITER,
      'private-read',
      60,
    );
    if (limited) return limited;
    return await handleReviewResolution(request, env);
  }

  const imageMatch = url.pathname.match(
    /^\/api\/pets\/([0-9a-f-]+)\/image$/iu,
  );
  if (imageMatch && isUuid(imageMatch[1])) {
    const limited = await enforceRateLimit(
      request,
      env.IMAGE_RATE_LIMITER,
      'image',
      60,
    );
    if (limited) {
      return limited;
    }
    return await handlePublicPetImage(request, env, imageMatch[1], ctx);
  }

  const shareImageMatch = url.pathname.match(
    /^\/api\/pets\/([0-9a-f-]+)\/share-image$/iu,
  );
  if (shareImageMatch && isUuid(shareImageMatch[1])) {
    const limited = await enforceRateLimit(
      request,
      env.SHARE_IMAGE_RATE_LIMITER,
      'share-image',
      60,
    );
    if (limited) {
      return limited;
    }
    return await handlePetShareImage(request, env, shareImageMatch[1], ctx);
  }

  const petDetailMatch = url.pathname.match(
    /^\/api\/pets\/([0-9a-f-]+)$/iu,
  );
  if (petDetailMatch && isUuid(petDetailMatch[1])) {
    const limited = await enforceRateLimit(
      request,
      env.PUBLIC_DETAIL_RATE_LIMITER,
      'public-detail',
      60,
    );
    if (limited) return limited;
    return await handlePublicPetDetail(request, env, petDetailMatch[1]);
  }

  const reportMatch = url.pathname.match(
    /^\/api\/pets\/([0-9a-f-]+)\/report$/iu,
  );
  if (reportMatch && isUuid(reportMatch[1])) {
    if (request.method === 'POST') {
      const limited = await enforceRateLimit(
        request,
        env.REPORT_RATE_LIMITER,
        'report',
        60,
      );
      if (limited) {
        return limited;
      }
    }
    return await handlePetReport(request, env, reportMatch[1]);
  }

  if (url.pathname.startsWith('/pet/')) {
    const limited = await enforceRateLimit(
      request,
      env.PUBLIC_DETAIL_RATE_LIMITER,
      'public-detail',
      60,
    );
    if (limited) return limited;
    const pageMatch = url.pathname.match(
      /^\/pet\/([0-9a-f-]+)\/?$/iu,
    );
    return await handlePetPage(request, env, pageMatch?.[1] ?? null);
  }

  return jsonError('Not found', 404);
} catch (error) {
  console.error(
    JSON.stringify({
      level: 'error',
      message: 'request_failed',
      method: request.method,
      path: url.pathname,
      error: error instanceof Error ? error.message : String(error),
    }),
  );
  return jsonError('Internal server error', 500);
}

}

