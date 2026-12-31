// Point d'entrée sur Vercel : le même serveur que sur le PC.
import { createHandler } from '../server.mjs';

export default createHandler({ online: true });
