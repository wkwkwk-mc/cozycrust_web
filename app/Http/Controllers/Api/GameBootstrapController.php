<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Concerns\ResolvesPlayerProfile;
use App\Http\Controllers\Controller;
use App\Models\SaveSlot;
use App\Services\SaveSlotService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class GameBootstrapController extends Controller
{
    use ResolvesPlayerProfile;

    public function bootstrap(Request $request, SaveSlotService $saveSlotService): JsonResponse
    {
        $profile = $this->resolveProfile($request, $saveSlotService);
        $payload = $saveSlotService->buildBootstrapPayload($profile, true);
        $payload['authenticated'] = true;

        return $this->jsonWithDeviceCookie($payload, $profile);
    }

    public function switchSlot(Request $request, SaveSlotService $saveSlotService): JsonResponse
    {
        $validated = $request->validate([
            'slotNumber' => ['required', 'integer', 'min:1', 'max:3'],
        ]);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $targetNum = (int) $validated['slotNumber'];

        $targetSlot = SaveSlot::where('player_profile_id', $profile->id)
            ->where('slot_number', $targetNum)
            ->first();

        $targetIsEmpty = $targetSlot === null
            || (! $targetSlot->has_started
                && ! $targetSlot->profile_setup_done
                && (int) $targetSlot->current_day === 1
                && (int) $targetSlot->total_orders_served === 0);

        if ($targetIsEmpty && $targetNum !== (int) $profile->active_slot_number) {
            return response()->json([
                'message' => "Slot {$targetNum} has no saved game yet. Tap New to start a game in this slot.",
            ], 422);
        }

        $currentSlot = $saveSlotService->activeSlot($profile);
        $saveSlotService->syncNormalizedTables($currentSlot, 'slot_autosave', 'before_switch');

        $profile->update(['active_slot_number' => $targetNum]);
        $profile->refresh();

        $payload = $saveSlotService->buildBootstrapPayload($profile, false);
        $payload['authenticated'] = true;

        return $this->jsonWithDeviceCookie($payload, $profile);
    }

    public function startFreshInSlot(Request $request, SaveSlotService $saveSlotService): JsonResponse
    {
        $validated = $request->validate([
            'slotNumber' => ['required', 'integer', 'min:1', 'max:3'],
        ]);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $targetNum = (int) $validated['slotNumber'];

        DB::transaction(function () use ($profile, $targetNum, $saveSlotService): void {
            $profile->update(['active_slot_number' => $targetNum]);
            $slot = SaveSlot::where('player_profile_id', $profile->id)
                ->where('slot_number', $targetNum)
                ->lockForUpdate()
                ->firstOrFail();

            $saveSlotService->resetSlot($slot, true);
        });

        $payload = $saveSlotService->buildBootstrapPayload($profile->fresh() ?? $profile, false);
        $payload['authenticated'] = true;

        return $this->jsonWithDeviceCookie($payload, $profile);
    }

    public function deleteSlot(Request $request, int $slotNumber, SaveSlotService $saveSlotService): JsonResponse
    {
        $targetNum = max(1, min(SaveSlotService::SLOT_COUNT, $slotNumber));
        $profile = $this->resolveProfile($request, $saveSlotService);

        DB::transaction(function () use ($profile, $targetNum, $saveSlotService): void {
            $slot = SaveSlot::where('player_profile_id', $profile->id)
                ->where('slot_number', $targetNum)
                ->lockForUpdate()
                ->firstOrFail();

            $saveSlotService->resetSlot($slot, false);
        });

        $payload = $saveSlotService->buildBootstrapPayload($profile->fresh() ?? $profile, false);
        $payload['authenticated'] = true;

        return $this->jsonWithDeviceCookie($payload, $profile);
    }

    public function updateProfileSetup(Request $request, SaveSlotService $saveSlotService): JsonResponse
    {
        $validated = $request->validate([
            'playerName' => ['required', 'string', 'min:1', 'max:24'],
            'pizzeriaName' => ['required', 'string', 'min:1', 'max:32'],
        ]);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $slot = $saveSlotService->activeSlot($profile);
        $slot->update([
            'has_started' => true,
            'is_empty' => false,
            'player_name' => trim($validated['playerName']),
            'pizzeria_name' => trim($validated['pizzeriaName']),
            'profile_setup_done' => true,
        ]);

        $saveSlotService->syncNormalizedTables(
            $slot,
            'update_profile',
            "{$slot->player_name}@{$slot->pizzeria_name}"
        );

        return $this->jsonWithDeviceCookie([
            'state' => $saveSlotService->slotToClientState($slot->fresh() ?? $slot),
            'slots' => $saveSlotService->listSlotSummaries($profile),
        ], $profile);
    }

    public function ensureStarted(Request $request, SaveSlotService $saveSlotService): JsonResponse
    {
        $profile = $this->resolveProfile($request, $saveSlotService);
        $slot = $saveSlotService->activeSlot($profile);
        if (! $slot->has_started) {
            $slot->update([
                'has_started' => true,
                'is_empty' => false,
            ]);
            $saveSlotService->syncNormalizedTables($slot, 'start', "Day {$slot->current_day}");
        }

        return $this->jsonWithDeviceCookie([
            'state' => $saveSlotService->slotToClientState($slot->fresh() ?? $slot),
            'slots' => $saveSlotService->listSlotSummaries($profile),
        ], $profile);
    }

    public function updateSettings(Request $request, SaveSlotService $saveSlotService): JsonResponse
    {
        $validated = $request->validate([
            'bgmVolume' => ['required', 'numeric', 'min:0', 'max:1'],
            'sfxVolume' => ['required', 'numeric', 'min:0', 'max:1'],
            'ambientVolume' => ['sometimes', 'numeric', 'min:0', 'max:1'],
            'bgmMuted' => ['required', 'boolean'],
            'sfxMuted' => ['required', 'boolean'],
            'textSpeed' => ['required', 'numeric', 'min:0.5', 'max:2.5'],
            'hapticsEnabled' => ['required', 'boolean'],
            'screenShakeEnabled' => ['required', 'boolean'],
        ]);
        $validated['ambientVolume'] = (float) ($validated['ambientVolume'] ?? 0.45);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $profile->update(['settings_json' => $validated]);

        return $this->jsonWithDeviceCookie([
            'settings' => $validated,
        ], $profile);
    }
}
