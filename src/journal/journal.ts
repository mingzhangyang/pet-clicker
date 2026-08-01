/**
 * Everything a journal page runs.
 *
 * The prose is already in the HTML, so this exists for two reasons only. It
 * carries the stylesheet import, which is how the page joins the same Rollup
 * graph as every other entry and ends up linking the one shared, hashed CSS
 * chunk rather than a duplicate of its own. And it applies a stored theme
 * override, which is the one piece of the site's appearance that CSS cannot
 * work out on its own.
 */
import {applyTheme, storedPreference} from '../lib/theme-dom';
import '../index.css';

applyTheme(storedPreference());
