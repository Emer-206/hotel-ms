import { Hono } from 'hono';
import type { AppEnv } from '../../types';
import { stockRoutes } from './stock';
import { setupRoutes } from './setup';
import { productRoutes } from './products';
import { recipeRoutes } from './recipes';

export const inventoryRoutes = new Hono<AppEnv>();
inventoryRoutes.route('/stock', stockRoutes);
inventoryRoutes.route('/', setupRoutes);
inventoryRoutes.route('/', productRoutes);
inventoryRoutes.route('/', recipeRoutes);