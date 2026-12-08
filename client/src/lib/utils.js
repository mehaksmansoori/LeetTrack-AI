export const formatNumber = (value) => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "Unavailable";
  }

  return new Intl.NumberFormat("en-IN").format(value);
};

export const formatDelta = (value) => {
  if (value > 0) {
    return `+${value}`;
  }

  return `${value || 0}`;
};
