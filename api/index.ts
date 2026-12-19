import { handle } from 'hono/vercel';
import { app } from '../src/web/app';

export default handle(app);
