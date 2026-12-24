// O que muda entre a página local e a publicada. tools/publish.py grava a sua própria versão deste arquivo na cópia.

/** Arte do jogo (molduras, ícones, ilustrações e imagens de itens): é da GGG. Falso = formas simples, letras e nomes. */
export const GAME_ART = true;

/** Pasta da arte da árvore. Na cópia pública é a do pacote oficial da GGG (tools/build_official_tree_art.py). */
export const TREE_ART = 'art/';

/** Equipamento do Squire que a página já traz (publish.py --squire, só numa cópia privada). null = não traz. */
export const OWN_SQUIRE = null;

/** Build que abre quando este navegador ainda não tem nenhuma (publish.py --build, só numa cópia privada). null = vazia. */
export const OWN_BUILD = null;
