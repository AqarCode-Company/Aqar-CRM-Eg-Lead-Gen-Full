/**
 * The entry of an application's Worker. The deploy script copies it to `apps/<app>/.open-next/`,
 * beside the built `worker.js`, and its imports are written for that place.
 *
 * The API answers on the application's own origin, through the binding to the API Worker, so a copy
 * needs no allowed origin and no preflight. The crm-sales copy is the one address of the copies, as
 * it is on Vercel: it hands another application's paths to that application's Worker. Only that copy
 * has those bindings, so in every other Worker the last line answers.
 */
import { zoneOf } from '../../crm-sales/zones';
import app from './worker.js';

export default {
  fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) return env.API.fetch(request);
    const zone = env[`ZONE_${zoneOf(pathname)}`];
    return zone ? zone.fetch(request) : app.fetch(request, env, ctx);
  },
};
