const postcssFunctions = require("postcss-functions");

module.exports = {
  plugins: [
    postcssFunctions({
      functions: {
        bkp: function (size = "lg", type = "em") {
          const sizeMap = {
            lg: "64", // 1024px
            md: "48", // 768px
            sm: "30", // 480px
          };

          return `${sizeMap[size]}${type}`;
        },

        // -----------------------------
        //  Fluid Clamp values
        // -----------------------------
        fluid: function (maxStr, minStr) {
          const viewMax = 90; // ! Match with --view-max in base.css
          const viewMin = 26.5; // ! Match with --view-min in base.css

          const maxVal = parseFloat(maxStr);
          const minVal = parseFloat(minStr);

          const slope = (maxVal - minVal) / (viewMax - viewMin);
          const intersection = minVal - slope * viewMin;

          const finalMax = maxStr.includes("rem") ? maxStr : `${maxStr}rem`;
          const finalMin = minStr.includes("rem") ? minStr : `${minStr}rem`;
          const finalIntersection = `${intersection}rem`;

          return `clamp(${finalMin}, calc(${finalIntersection} + ${slope * 100}vw), ${finalMax})`;
        },
      },
    }),
  ],
};
