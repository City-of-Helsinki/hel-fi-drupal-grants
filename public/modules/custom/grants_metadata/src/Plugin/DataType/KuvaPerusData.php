<?php

namespace Drupal\grants_metadata\Plugin\DataType;

use Drupal\Core\TypedData\Plugin\DataType\Map;

/**
 * KuvaPerus DataType.
 *
 * @DataType(
 * id = "grants_metadata_kuvaperus",
 * label = @Translation("Taide ja kulttuuri: taiteen perusopetuksen avustus"),
 * definition_class =
 *   "\Drupal\grants_metadata\TypedData\Definition\KuvaPerusDefinition"
 * )
 */
class KuvaPerusData extends Map {

  use DataFormatTrait;

  /**
   * {@inheritdoc}
   */
  public function getPropertyPath() {
    if (isset($this->parent)) {
      // The property path of this data object is the parent's path appended
      // by this object's name.
      $prefix = $this->parent->getPropertyPath();
      return ((is_string($prefix) && strlen($prefix)) ? $prefix . '.' : '') . $this->name;
    }
    // If no parent is set, this is the root of the data tree. Thus the property
    // path equals the name of this data object.
    elseif (isset($this->name)) {
      return (string) $this->name;
    }
    return '';
  }

}
