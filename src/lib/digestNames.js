// Un aviso agrupado dice cuáles son (Elisa y Rodny, 1 de diciembre de 2026: «¿cuáles son esos 5 clientes?»).
/** Los nombres de un resumen, legibles: hasta seis enteros y, si hay más, «y N más». */
export const digestNames = (names) => {
    const shown = names.slice(0, 6);
    const rest = names.length - shown.length;
    if (rest > 0) return `${shown.join(', ')} y ${rest} más`;
    return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} y ${shown[shown.length - 1]}` : shown[0] || '';
};
