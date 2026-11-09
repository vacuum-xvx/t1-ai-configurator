import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { TableHeader, TableHead, Table, TableBody, TableRow, TableCell } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import mockData from '@/mocks/config.json'
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { useForm } from 'react-hook-form';
import { Field, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog';
import { useSearchParams } from 'react-router';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export default function CatalogPage() {
    const [data, setData] = useState(mockData);
    const [activeTab, setActiveTab] = useState('all');
    const [editingItem, setEditingItem] = useState(null);
    const [search, setSearch] = useState('');
    const [deletedId, setDeletedId] = useState(null);
    const [searchParams, setSearchParams] = useSearchParams();
    const isAddModalOpen = searchParams.get('add') === 'true';
    const closeModal = () => {
        setSearchParams({})
    }
    let filteredData = data.filter((item) =>{
        const matchesTab = activeTab === 'all' || item.type === activeTab;
        const matchesSearch = item.name.toLowerCase().includes(search.toLowerCase());

        return matchesSearch && matchesTab
    })

    const addForm = useForm({
        defaultValues: {
            type: 'model',
            name: '',
            specs: '',
            source: '',
            date: new Date().toISOString().split('T')[0],
        }
    });

    const onSubmit = (formData) => {
        if (editingItem) {
            const updatedData = data.map(item => 
            item.id === editingItem.id ? { ...item, ...formData } : item
            );
            setData(updatedData);
        } else {
            const newItem = {
            id: Date.now().toString(),
            ...formData,
            };
            setData([newItem, ...data]);
        }

        closeModal();
        setEditingItem(null);
        addForm.reset();
    };

    const handleDelete = (id) => {
        setData(data.filter(item => item.id !== id));
        setDeletedId(null);
    };

    const handleEdit = (item) => {
        setEditingItem(item);
        
        const specsString = item.specs 
            ? (typeof item.specs === 'string' ? item.specs : Object.values(item.specs).join(' · '))
            : '';

        addForm.reset({
            ...item,
            specs: specsString,
        });
        
        setSearchParams({});
    };
    return (
    <>
        <div className="flex flex-col gap-6 p-6">
            <section>
                <div className="border border-border rounded-xl p-4">
                    <div className='flex items-center justify-between'>
                        <Tabs defaultValue="all" value={activeTab} onValueChange={setActiveTab} className="flex flex-col gap-4">
                            <TabsList>
                                <TabsTrigger
                                    value="all"
                                    className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 px-6 py-1"
                                >
                                    Все
                                </TabsTrigger>
                                <TabsTrigger
                                    value="model"
                                    className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 px-6 py-1"
                                >
                                    Модели
                                </TabsTrigger>
                                <TabsTrigger
                                    value="gpu"
                                    className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 px-6 py-1"
                                >
                                    GPU
                                </TabsTrigger>
                                <TabsTrigger
                                    value="config"
                                    className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 px-6 py-1"
                                >
                                    Конфигурации
                                </TabsTrigger>
                            </TabsList>
                        </Tabs>
                        <Input
                            className='w-1/4'
                            placeholder='инференс 70B'
                            onChange={(e) => setSearch(e.target.value)}  
                        />
                    </div>
                </div>
            
            </section>
            <div className="border border-border rounded-xl bg-background overflow-hidden">
                <Table>
                    <TableHeader>
                        <TableRow className="border-b border-navy hover:bg-transparent">
                            <TableHead className="text-brand font-bold py-3 px-4 w-[120px]">Тип</TableHead>
                            <TableHead className="text-brand font-bold py-3 px-4">Название</TableHead>
                            <TableHead className="text-brand font-bold py-3 px-4">Характеристики</TableHead>
                            <TableHead className="text-brand font-bold py-3 px-4">Источник · дата</TableHead>
                            <TableHead className="w-[80px]"></TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                    {filteredData.map(item => (
                        <TableRow key={item.id}>
                            <TableCell className="py-3 px-4">
                                <Badge className={item.type === 'model'
                                    ? 'bg-brand/20 text-brand-deep border-0'
                                    : item.type === 'gpu' || item.type === 'GPU'
                                    ? 'bg-success text-foreground border-0'
                                    : 'bg-transparent text-muted-foreground border border-border'}>
                                        {item.type === 'model' ? 'модель' : item.type === 'gpu' ? 'GPU' : 'сборка'}
                                </Badge>
                            </TableCell>
                            <TableCell className='py-3 px-4'>
                                {item.name}
                            </TableCell>
                            <TableCell className='py-3 px-4'>
                                {item.specs 
                                    ? (typeof item.specs === 'string' 
                                        ? item.specs 
                                        : Object.values(item.specs).join(' · ')) 
                                    : 'нет данных'}
                            </TableCell>
                            <TableCell className="py-3 px-4 text-sm text-muted-foreground">
                                {item.source} · {item.date}
                            </TableCell>
                            <TableCell className="py-3 px-4">
                                <Icon icon="solar:trash-bin-trash-linear"
                                    className="text-muted-foreground hover:text-destructive transition-colors"
                                    onClick={() => setDeletedId(item.id)}></Icon>
                            </TableCell>
                            <TableCell className="py-3 px-4 flex gap-2">
                                <Icon 
                                    icon="solar:pen-linear" 
                                    className="text-muted-foreground hover:text-primary cursor-pointer transition-colors"
                                    onClick={() => handleEdit(item)} 
                                />
                                <Icon 
                                    icon="solar:trash-bin-trash-linear"
                                    className="text-muted-foreground hover:text-destructive cursor-pointer transition-colors"
                                    onClick={() => setDeletedId(item.id)} 
                                />
                            </TableCell>
                        </TableRow>
                    ))}
                    </TableBody>
                </Table>
            </div>
        </div>  
        <Dialog open={isAddModalOpen || !!editingItem} onOpenChange={(open) => {
            if (!open) {
                closeModal();
                setEditingItem(null);
                addForm.reset();
            }
        }}>
            <DialogContent>
                <DialogTitle>{editingItem ? 'Редактировать запись' : 'Добавить запись'}</DialogTitle>
                <form onSubmit={addForm.handleSubmit(onSubmit)} className="space-y-4">
                    <Field>
                    <FieldLabel>Тип записи</FieldLabel>
                    <Select onValueChange={(val) => addForm.setValue('type', val)} defaultValue={addForm.watch('type')}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                        <SelectItem value="model">Модель</SelectItem>
                        <SelectItem value="gpu">GPU</SelectItem>
                        <SelectItem value="config">Конфигурация</SelectItem>
                        </SelectContent>
                    </Select>
                    </Field>
                    <Field>
                        <FieldLabel>Название</FieldLabel>
                        <Input {...addForm.register('name', { required: 'Введите название' })} />
                    </Field>
                    <Field>
                        <FieldLabel>Характеристики</FieldLabel>
                        <Input {...addForm.register('specs')} placeholder="70 млрд · контекст 128K" />
                    </Field>
                    <Field>
                        <FieldLabel>Источник</FieldLabel>
                        <Input {...addForm.register('source')} />
                    </Field>
                    <Field>
                        <FieldLabel>Дата сверки</FieldLabel>
                        <Input type="date" {...addForm.register('date')} />
                    </Field>

                    <Button type="submit" className="w-full">
                        {editingItem ? 'Сохранить изменения' : 'Создать'}
                    </Button>
                </form>
            </DialogContent>
        </Dialog>
        <AlertDialog open={!!deletedId} onOpenChange={(open) => !open && setDeletedId(null)}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Удалить запись?</AlertDialogTitle>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Отмена</AlertDialogCancel>
                    <AlertDialogAction onClick={() => handleDelete(deletedId)} className="bg-destructive text-white hover:bg-destructive/90">
                        Удалить
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    </>       
    )
}