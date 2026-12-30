import React from "react";
import { useParams, useSearchParams } from "@/lib/react-router";
import Designer from "./components/Designer";

/* ---------------- STATIC SVG CONFIG ---------------- */
const svgMap = {
  polotshirt: [
    "/polo/front.svg",
    "/polo/back.svg",
    "/polo/left.svg",
    "/polo/right.svg",
  ],
  roundneck: [
    "/round/front.svg",
    "/round/back.svg",
    "/round/left.svg",
    "/round/right.svg",
  ],
};

const labelMap = {
  polotshirt: {
    fullTshirt: "Body",
    collar: "Collar",
    sleeves: "Sleeves",
  },
  roundneck: {
    fullTshirt: "Body",
    collar: "Neck Rib",
    sleeves: "Sleeves",
  },
};

const garmentNames = {
  polotshirt: "Custom polo T-shirt",
  roundneck: "Custom round-neck T-shirt",
};

/* ---------------- SVG SHAPES THAT MAKE UP EACH COLOURABLE PART ---------------- */
const partMapSet = {
  polotshirt: {
    collar: [
      "front-part-7",
      "front-part-12",
      "front-part-23",
      "front-part-50",
      "front-part-51",
      "front-part-36",
      "front-part-14",
      "front-part-15",
      "back-part-7",
      "back-part-12",
      "back-part-11",
      "left-part-7",
      "left-part-13",
      "left-part-69",
      "left-part-10",
      "left-part-11",
      "right-part-12",
      "right-part-5",
      "right-part-50",
      "right-part-7",
      "right-part-11",
    ],
    sleeves: [
      "front-part-5",
      "front-part-6",
      "back-part-5",
      "back-part-4",
      "right-part-4",
      "left-part-4",
    ],
    fullTshirt: [
      "front-part-2",
      "front-part-8",
      "front-part-10",
      "back-part-2",
      "back-part-6",
      "left-part-2",
      "left-part-9",
      "left-part-12",
      "left-part-8",
      "right-part-2",
      "right-part-9",
      "right-part-8",
      "right-part-6",
    ],
  },

  roundneck: {
    fullTshirt: [
      "front_path_2",
      "front_path_6",
      "front_path_8",
      "back_path_2",
      "back_path_6",
      "left_path_6",
      "left_path_2",
      "right_path_1",
      "right_path_6",
    ],
    sleeves: [
      "front_path_4",
      "front_path_5",
      "back_path_4",
      "back_path_5",
      "left_path_3",
      "right_path_3",
    ],
    collar: [
      "front_path_7",
      "front_path_10",
      "front_path_11",
      "front_path_9",
      "back_path_8",
      "back_path_11",
      "back_path_12",
      "left_path_8",
      "left_path_7",
      "left_path_9",
      "right_path_8",
      "right_path_9",
      "right_path_7",
    ],
  },
};

const CustomizerSVG = () => {
  const params = useParams();
  const [search] = useSearchParams();
  const { productType } = params; // the route only accepts GARMENT_TYPES
  // Set by the product page, so the enquiry names the product being viewed.
  const product = (search.get("product") || "").trim().slice(0, 200);

  // Each product keeps its own design, like the photo products.
  const storageKey = `cp-design:${productType}:${product}`;

  return (
    <Designer
      key={storageKey}
      title="Create your design"
      productName={product ? `${garmentNames[productType]} (${product})` : garmentNames[productType]}
      sources={svgMap[productType]}
      partMap={partMapSet[productType]}
      colorLabels={labelMap[productType]}
      storageKey={storageKey}
    />
  );
};

export default CustomizerSVG;
