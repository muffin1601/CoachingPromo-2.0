import React from "react";
import PageBanner from "../components/PageBanner";
import PageMeta from "../components/PageMeta";
import AboutUs from "../components/AboutUs";
import Gallery from "../components/Gallery";
import CatalogueCTA from "../components/CatalogueCTA";
import CustomizationExperience from "../components/CustomizationExperience";

const AboutUsPage = () => {
  return (
    <>
      <PageMeta
        title="About Us | CoachingPromo"
        description="Learn about CoachingPromo - India's trusted supplier for custom T-shirts, bags, student kits, event merchandise and promotional products for Coaching institutes, schools, colleges and universities."
        canonical={`${(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000")}/about`}
      />

      <PageBanner
        title="About Us"
        background="/apparel.webp"
        breadcrumb={[{ label: "About" }]}
      />

      <AboutUs />
      <CustomizationExperience />
      <Gallery />
      <CatalogueCTA />
    </>
  );
};

export default AboutUsPage;
