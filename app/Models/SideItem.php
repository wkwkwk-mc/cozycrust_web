<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SideItem extends Model
{
    public $incrementing = false;

    public $timestamps = false;

    protected $keyType = 'string';

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'price_coins' => 'integer',
            'pantry_cost' => 'integer',
            'unlock_day' => 'integer',
            'sort_order' => 'integer',
        ];
    }
}
