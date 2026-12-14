import Text from "$/components/typography/text/text";
import Button from "$/components/ui/button/button";
import "./card-example.css";

export default function CardExample() {
  return (
    <article className="card-example | card">
      <Text tag="h3" textStyle="h5" maxWidth={0}>
        Card Title Here
      </Text>
      <Text tag="p" textStyle="md" maxWidth={0}>
        Lorem ipsum dolor sit amet, consectetur adipisicing elit. Totam
        consequuntur laboriosam perspiciatis iure excepturi iste.
      </Text>

      <Button variant="secondary">
        <Button.Icon />
        Get Started
      </Button>
    </article>
  );
}
