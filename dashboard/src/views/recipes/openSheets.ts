import { toast } from '../../app/ui';

// Today and Search can open recipe sheets without loading them until a user needs one.
function showLoadError(): void {
  toast('Couldn’t open the recipe. Reload the dashboard and try again.', { icon: 'x' });
}

export function openRecipe(id: string, day?: string): void {
  void import('./RecipeSheet').then((m) => m.openRecipe(id, day)).catch(showLoadError);
}

export function openAddRecipe(start: { link?: string; title?: string }): void {
  void import('./AddRecipeSheet').then((m) => m.openAddRecipe(start)).catch(showLoadError);
}
