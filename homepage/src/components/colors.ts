const LAYERS = ["#6ea8cf", "#dca968", "#7dbb8e", "#b196d6", "#d58a9a", "#69bdb2"];
export const layerColor = (i: number) => LAYERS[i % LAYERS.length];
