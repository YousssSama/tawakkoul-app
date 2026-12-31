// Point d'entrée sur Vercel : le même serveur que sur le PC, avec un mot de passe obligatoire.
import { createHandler } from '../server.mjs';

export default createHandler({ online: true });
