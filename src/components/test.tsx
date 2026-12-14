import Slider from "./interactive/slider/slider";

export default function ExampleTabs() {
  return (
    <Slider slidesPerView={{ base: 3, lg: 3, md: 2, sm: 1 }}>
      <Slider.Track>
        <Slider.Slide>Slide 1</Slider.Slide>
        <Slider.Slide>Slide 2</Slider.Slide>
        <Slider.Slide>Slide 3</Slider.Slide>
        <Slider.Slide>Slide 4</Slider.Slide>
        <Slider.Slide>Slide 5</Slider.Slide>
      </Slider.Track>

      <div className="slider-controls">
        <Slider.Prev />
        <Slider.Dots />
        <Slider.Next />
      </div>
    </Slider>
  );
}
