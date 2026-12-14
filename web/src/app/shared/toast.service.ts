import { Injectable, inject } from '@angular/core';
import { MatSnackBar, MatSnackBarConfig } from '@angular/material/snack-bar';
import { TEXTS } from './texts';

const POSITION: MatSnackBarConfig = { horizontalPosition: 'end', verticalPosition: 'top' };

/** Avisos breves arriba a la derecha con el resultado de una acción. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly snackBar = inject(MatSnackBar);

  success(message: string): void {
    this.snackBar.open(message, undefined, { ...POSITION, duration: 4000 });
  }

  /** Dura más y se puede cerrar: puede traer un código de referencia. */
  error(message: string): void {
    this.snackBar.open(message, TEXTS.errors.dismiss, { ...POSITION, duration: 10000 });
  }
}
