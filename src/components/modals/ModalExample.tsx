import { X } from "lucide-react";
import Dialog from "../interactive/dialog/dialog";
import Button from "../ui/button/button";

export default function ModalExample() {
  return (
    <Dialog>
      <Dialog.Open asChild>
        <Button tag="button" variant="secondary">
          <Button.Icon />
          Instant Quote
        </Button>
      </Dialog.Open>

      <Dialog.Content>
        <p>I'm Content</p>
        <input type="text" placeholder="name..." />

        <Dialog.Close>
          <X />
        </Dialog.Close>
      </Dialog.Content>
    </Dialog>
  );
}
